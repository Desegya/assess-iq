import { EntitlementsService } from '../entitlements/entitlements.service'
import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { StorageService } from '../storage/storage.service'
import { AiService } from '../ai/ai.service'
import { AuthUser, UserRole } from '@assessiq/types'
import { DocumentType } from '@assessiq/db'
import { UploadDocumentDto } from './dto/upload-document.dto'
import { extractTopicsHeuristically } from './topic-extraction-fallback'
import { RetrievalService } from '../learning/retrieval.service'
import { extractPdfText } from '../../common/pdf-text'
import mammoth from 'mammoth'
import JSZip from 'jszip'
import { documentMime } from './document-mime'
import { extractPptText } from './ppt-text'

const ALLOWED_MIMETYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
])

const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ai: AiService,
    private readonly retrieval: RetrievalService,
    private readonly entitlements?: EntitlementsService,
  ) {}

  // ─── Upload ────────────────────────────────────────────────────────────────

  async upload(file: Express.Multer.File, dto: UploadDocumentDto, user: AuthUser) {
    if (!user.organizationId && user.role !== UserRole.STUDENT) {
      throw new ForbiddenException('You must belong to an organisation to upload documents')
    }
    const mime = documentMime(file)
    if (!ALLOWED_MIMETYPES.has(mime)) {
      throw new BadRequestException(
        'File type not supported. Upload a PDF, Word, PowerPoint (.ppt or .pptx), or text file.',
      )
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('File exceeds the 20 MB limit')
    }

    const course = dto.courseId
      ? await this.prisma.course.findFirst({
          where: user.organizationId
            ? { id: dto.courseId, organizationId: user.organizationId }
            : { id: dto.courseId, ownerId: user.id },
          include: { topics: { where: { archivedAt: null }, select: { name: true } } },
        })
      : null
    if (dto.courseId && !course) throw new NotFoundException('Course not found')
    const fileType = this.detectFileType(mime)

    // Create record in UPLOADING state so the client can see progress
    const create = async (db: PrismaService | any) => {
      if (this.entitlements && !user.organizationId) {
        const total = await db.document.aggregate({ where: { uploadedById: user.id }, _sum: { fileSizeBytes: true }, _count: true })
        await this.entitlements.check(db, user.id, 'documents', total._count)
        await this.entitlements.check(db, user.id, 'storageBytes', total._sum.fileSizeBytes ?? 0, file.size)
        await this.entitlements.check(db, user.id, 'uploadBytes', 0, file.size)
        if (dto.courseId) await this.entitlements.check(db, user.id, 'documentsPerCourse', await db.document.count({ where: { uploadedById: user.id, courseId: dto.courseId } }))
      }
      return db.document.create({
      data: {
        organizationId: user.organizationId,
        uploadedById: user.id,
        courseId: dto.courseId ?? null,
        fileName: file.originalname,
        fileType,
        fileUrl: '',
        fileSizeBytes: file.size,
        status: 'UPLOADING',
        materialReviewStatus: course ? 'PENDING' : 'APPROVED',
      },
    })
    }
    const doc = this.entitlements && !user.organizationId ? await this.entitlements.capacity(user.id, create) : await create(this.prisma)

    try {
      // ── 1. Store in R2 ─────────────────────────────────────────────────────
      const scopeKey = user.organizationId ?? `personal/${user.id}`
      const key = `${scopeKey}/documents/${doc.id}/${file.originalname}`
      await this.storage.uploadBuffer(key, file.buffer, mime)

      await this.prisma.document.update({
        where: { id: doc.id },
        data: { fileUrl: key, status: 'PROCESSING' },
      })

      // ── 2. Extract text ────────────────────────────────────────────────────
      const { text, pageCount } = await this.extractText(file.buffer, fileType)
      const chunks = this.chunkText(text)
      let materialReviewStatus = 'APPROVED'
      let materialReviewReason: string | null = null
      if (course) {
        materialReviewStatus = 'NEEDS_REVIEW'
        materialReviewReason =
          'We could not confidently check whether this file belongs to this course. Please review it before using it.'
        if (text.trim()) {
          try {
            const assessment = await this.ai.assessCourseMaterial(
              `${course.title} (${course.subject})${course.description ? ': ' + course.description : ''}`,
              course.topics.map((topic) => topic.name),
              text,
              {
                userId: user.id,
                organizationId: user.organizationId ?? undefined,
                relatedEntityId: doc.id,
              },
            )
            materialReviewStatus = assessment.verdict === 'MATCH' ? 'APPROVED' : 'NEEDS_REVIEW'
            materialReviewReason =
              assessment.verdict === 'MISMATCH'
                ? `This file may belong to a different course. ${assessment.reason}`
                : assessment.verdict === 'UNCERTAIN'
                  ? `We are not sure this file belongs to this course. ${assessment.reason}`
                  : assessment.reason
          } catch (error) {
            this.logger.warn(`Course material check unavailable for document ${doc.id}`)
          }
        } else
          materialReviewReason =
            'We could not read any text from this file to check its course relevance.'
      }

      // ── 3. Mark READY ──────────────────────────────────────────────────────
      const ready = await this.prisma.document.update({
        where: { id: doc.id },
        data: {
          status: 'READY',
          materialReviewStatus,
          materialReviewReason,
          extractedText: text,
          pageCount: pageCount ?? null,
          chunkCount: chunks.length,
        },
        include: {
          uploadedBy: { select: { id: true, name: true } },
          course: { select: { id: true, title: true } },
        },
      })

      this.logger.log(
        `Document ${doc.id} ready — ${chunks.length} chunks from ${file.originalname}`,
      )

      // ── 4. Index passages for retrieval (course material only; never blocks the upload) ──
      if (materialReviewStatus === 'APPROVED')
        await this.retrieval
          .indexDocument(ready, user)
          .catch((err) =>
            this.logger.warn(`Indexing failed for document ${doc.id}: ${String(err)}`),
          )
      return ready
    } catch (err) {
      this.logger.error(`Failed to process document ${doc.id}`, err)
      await this.prisma.document
        .update({ where: { id: doc.id }, data: { status: 'FAILED' } })
        .catch(() => undefined)
      throw err
    }
  }

  // ─── List ──────────────────────────────────────────────────────────────────

  async findAll(user: AuthUser, courseId?: string) {
    return this.prisma.document.findMany({
      where: {
        ...(user.organizationId
          ? { organizationId: user.organizationId }
          : { uploadedById: user.id }),
        ...(courseId ? { courseId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fileName: true,
        materialReviewStatus: true,
        materialReviewReason: true,
        fileType: true,
        fileSizeBytes: true,
        status: true,
        pageCount: true,
        chunkCount: true,
        courseId: true,
        createdAt: true,
        updatedAt: true,
        uploadedBy: { select: { id: true, name: true } },
        course: { select: { id: true, title: true } },
      },
    })
  }

  // ─── Single ────────────────────────────────────────────────────────────────

  async findOne(id: string, user: AuthUser) {
    const doc = await this.prisma.document.findFirst({
      where: user.organizationId
        ? { id, organizationId: user.organizationId }
        : { id, uploadedById: user.id },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
      },
    })
    if (!doc) throw new NotFoundException('Document not found')
    return doc
  }

  // ─── Signed download URL ────────────────────────────────────────────────────

  async getDownloadUrl(id: string, user: AuthUser): Promise<{ url: string }> {
    const doc = await this.findOne(id, user)
    if (doc.status !== 'READY') {
      throw new BadRequestException('Document is not ready for download yet')
    }
    const url = await this.storage.getSignedDownloadUrl(doc.fileUrl)
    return { url }
  }

  // ─── Extract topics ─────────────────────────────────────────────────────────

  /**
   * Proposes candidate topics from a document's extracted text. Tries AI first;
   * falls back to a heuristic (no-AI) extraction if AI is unavailable or fails,
   * so this never blocks a student without a valid ANTHROPIC_API_KEY configured.
   * Proposals are not persisted — the caller reviews/edits before saving them as Topics.
   */
  async extractTopics(id: string, user: AuthUser) {
    const doc = await this.findOne(id, user)
    if (doc.status !== 'READY') {
      throw new BadRequestException(
        'Document is not ready yet — wait for text extraction to finish',
      )
    }
    if (!doc.extractedText) {
      throw new BadRequestException('Document has no extracted text')
    }

    try {
      const proposals = await this.ai.extractTopics(doc.extractedText, {
        userId: user.id,
        organizationId: user.organizationId ?? undefined,
        documentId: doc.id,
      })
      return { source: 'ai' as const, proposals }
    } catch (err) {
      this.logger.warn(
        `AI topic extraction failed for document ${id}, using fallback extraction: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
      return {
        source: 'fallback' as const,
        proposals: extractTopicsHeuristically(doc.extractedText),
      }
    }
  }

  async approveCourseMaterial(id: string, user: AuthUser) {
    const doc = await this.findOne(id, user)
    if (
      doc.uploadedById !== user.id &&
      user.role !== UserRole.ORG_ADMIN &&
      user.role !== UserRole.SUPER_ADMIN
    )
      throw new ForbiddenException('Only the uploader or an administrator can confirm this file')
    if (!doc.courseId || doc.status !== 'READY' || !doc.extractedText?.trim())
      throw new BadRequestException(
        'This file needs readable text and a course before it can be used',
      )
    if (doc.materialReviewStatus === 'APPROVED') return doc
    const approved = await this.prisma.document.update({
      where: { id },
      data: {
        materialReviewStatus: 'APPROVED',
        materialReviewReason: 'Confirmed for this course by the uploader or administrator.',
      },
    })
    await this.retrieval.indexDocument(approved, user).catch(() => undefined)
    return approved
  }

  // ─── Delete ────────────────────────────────────────────────────────────────

  async remove(id: string, user: AuthUser) {
    const doc = await this.findOne(id, user)

    const canDelete =
      doc.uploadedById === user.id ||
      user.role === UserRole.ORG_ADMIN ||
      user.role === UserRole.SUPER_ADMIN

    if (!canDelete) {
      throw new ForbiddenException('You do not have permission to delete this document')
    }

    if (doc.fileUrl) {
      await this.storage.delete(doc.fileUrl).catch(() => undefined)
    }

    await this.prisma.document.delete({ where: { id } })
    return { message: 'Document deleted' }
  }

  // ─── Internal helpers ──────────────────────────────────────────────────────

  private async extractText(
    buffer: Buffer,
    type: DocumentType,
  ): Promise<{ text: string; pageCount?: number }> {
    if (type === DocumentType.PDF) {
      try {
        const result = await extractPdfText(buffer)
        return { text: result.text, pageCount: result.pageCount }
      } catch (err) {
        this.logger.warn('PDF extraction failed, continuing without text', err)
        return { text: '' }
      }
    }

    if (type === DocumentType.DOCX) {
      try {
        const result = await mammoth.extractRawText({ buffer })
        return { text: result.value }
      } catch (err) {
        this.logger.warn('DOCX extraction failed, continuing without text', err)
        return { text: '' }
      }
    }

    if (type === DocumentType.PPT) return extractPptText(buffer)

    if (type === DocumentType.PPTX) {
      try {
        const result = await this.extractPptxText(buffer)
        if (!result.text.trim()) throw new Error('No readable slide text')
        return result
      } catch (err) {
        throw new BadRequestException(
          'We could not read text from this PowerPoint file. Remove password protection or upload a copy with selectable slide text.',
        )
      }
    }

    // Plain text
    return { text: buffer.toString('utf-8') }
  }

  // A .pptx is a zip of slide XML files; text runs live in <a:t> elements
  private async extractPptxText(buffer: Buffer): Promise<{ text: string; pageCount: number }> {
    const zip = await JSZip.loadAsync(buffer)
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]))

    const decode = (t: string) =>
      t
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')

    const slides: string[] = []
    for (const name of slideFiles) {
      const xml = await zip.file(name)!.async('string')
      // Keep paragraphs on separate lines so headings and bullets stay distinct
      const paragraphs = xml
        .split(/<\/a:p>/)
        .map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decode(m[1]!)).join(''))
      const text = paragraphs
        .map((p) => p.trim())
        .filter(Boolean)
        .join('\n')
      if (text) slides.push(text)
    }
    return { text: slides.join('\n\n'), pageCount: slideFiles.length }
  }

  /**
   * Split extracted text into ~1 000-character chunks on sentence boundaries.
   * These chunks are used later for AI question generation.
   */
  private chunkText(text: string, maxChunkSize = 1000): string[] {
    if (!text.trim()) return []

    const sentences = text.split(/(?<=[.!?])\s+/)
    const chunks: string[] = []
    let current = ''

    for (const sentence of sentences) {
      if (current.length > 0 && (current + ' ' + sentence).length > maxChunkSize) {
        chunks.push(current.trim())
        current = sentence
      } else {
        current = current ? `${current} ${sentence}` : sentence
      }
    }
    if (current.trim()) chunks.push(current.trim())

    return chunks
  }

  private detectFileType(mimetype: string): DocumentType {
    if (mimetype === 'application/vnd.ms-powerpoint') return DocumentType.PPT
    if (mimetype === 'application/pdf') return DocumentType.PDF
    if (mimetype === 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      return DocumentType.PPTX
    if (
      mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimetype === 'application/msword'
    ) {
      return DocumentType.DOCX
    }
    return DocumentType.TXT
  }
}
