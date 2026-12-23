import assert from 'node:assert/strict'
import test from 'node:test'
import { Multipart } from './multipart.ts'

test('a server reads back the same file, name and fields', async () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 256)
  const upload = new Multipart(
    { name: 'Week 3 “enzymes”.pdf', type: 'application/pdf', bytes },
    { courseId: 'c1' },
  )
  const form = (await new Response(upload.body, {
    headers: { 'Content-Type': upload.contentType },
  }).formData()) as unknown as { get(name: string): unknown }
  const file = form.get('file') as File
  assert.equal(form.get('courseId'), 'c1')
  assert.equal(file.name, 'Week 3 “enzymes”.pdf')
  assert.equal(file.type, 'application/pdf')
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes)
})

test('a file name cannot break out of its header', () => {
  const upload = new Multipart(
    { name: 'a"\r\nX: 1', type: 'text/plain', bytes: new Uint8Array() },
    {},
    'b',
  )
  assert.match(new TextDecoder().decode(upload.body), /filename="a%22 X: 1"\r\n/)
})
