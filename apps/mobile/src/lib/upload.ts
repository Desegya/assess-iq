import { getDocumentAsync } from 'expo-document-picker'
import { File } from 'expo-file-system'
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker'
import { api } from './api'
import { Multipart } from './multipart'
import { ApiError } from './session'
import type { CourseFile, FileMap } from './types'

export const NOTE_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
]
export const MAX_NOTE_BYTES = 20 * 1024 * 1024
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024

export interface Picked {
  uri: string
  name: string
  type: string
}

export async function fileForm(file: Picked, fields?: Record<string, string>) {
  const bytes = await new File(file.uri).bytes()
  return new Multipart({ name: file.name, type: file.type, bytes }, fields)
}

/** Waits once if the server is briefly busy, as it can be partway through several files. */
async function patiently<T>(work: () => Promise<T>) {
  try {
    return await work()
  } catch (error) {
    const wait = error instanceof ApiError && error.status === 429 ? error.retryAfter : null
    if (!wait || wait > 60) throw error
    await new Promise((r) => setTimeout(r, wait * 1000))
    return work()
  }
}

/** Opens the phone's file picker. Empty when the student closes it. */
export async function pickNotes(multiple = true): Promise<Picked[]> {
  const result = await getDocumentAsync({ type: NOTE_TYPES, multiple, copyToCacheDirectory: true })
  if (result.canceled) return []
  return result.assets.map((file) => ({
    uri: file.uri,
    name: file.name,
    type: file.mimeType ?? 'application/octet-stream',
  }))
}

export async function pickPhoto(from: 'camera' | 'library'): Promise<Picked | null> {
  if (from === 'camera') {
    const permission = await requestCameraPermissionsAsync()
    if (!permission.granted)
      throw new Error(
        'Allow the camera for NightKlass in your device’s settings, or choose a photo.',
      )
  }
  // Below full quality, the phone converts every photo to JPEG, which the server can read
  const options = { mediaTypes: 'images' as const, quality: 0.8 }
  const result = await (from === 'camera'
    ? launchCameraAsync(options)
    : launchImageLibraryAsync(options))
  const photo = result.canceled ? null : result.assets[0]
  if (!photo) return null
  if (new File(photo.uri).size > MAX_PHOTO_BYTES)
    throw new Error('This photo is over 10 MB. Try a smaller one.')
  return { uri: photo.uri, name: 'outline.jpg', type: photo.mimeType ?? 'image/jpeg' }
}

/** Sends a file and waits for its text to be read. */
export async function sendNote(courseId: string, file: Picked) {
  if (new File(file.uri).size > MAX_NOTE_BYTES)
    throw new Error('This file is over 20 MB. Try a smaller one.')
  const form = await fileForm(file, { courseId })
  const doc = await patiently(() => api.post<CourseFile>('/documents/upload', form))
  if (doc.status !== 'READY') throw new Error('We couldn’t read this file. Try a different one.')
  return doc
}

/** Matches a file to the course's topics. */
export const mapNote = (documentId: string) =>
  patiently(() => api.post<FileMap>(`/learning/documents/${documentId}/map`))

export const needsCheck = (doc: CourseFile) =>
  !!doc.materialReviewStatus && doc.materialReviewStatus !== 'APPROVED'
