/**
 * A file upload, written the way a browser writes it. Expo's own fetch cannot send files by address,
 * and it changes spaces in file names to %20, which students would then see in their notes.
 */
export class Multipart {
  readonly contentType: string
  readonly body: Uint8Array<ArrayBuffer>

  constructor(
    file: { name: string; type: string; bytes: Uint8Array },
    fields: Record<string, string> = {},
    boundary = `----NightKlass${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
  ) {
    const text = new TextEncoder()
    const name = file.name.replace(/"/g, '%22').replace(/[\r\n]+/g, ' ')
    const head = text.encode(
      Object.entries(fields)
        .map(
          ([k, v]) =>
            `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
        )
        .join('') +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\n` +
        `Content-Type: ${file.type}\r\n\r\n`,
    )
    const tail = text.encode(`\r\n--${boundary}--\r\n`)
    this.contentType = `multipart/form-data; boundary=${boundary}`
    this.body = new Uint8Array(head.length + file.bytes.length + tail.length)
    this.body.set(head)
    this.body.set(file.bytes, head.length)
    this.body.set(tail, head.length + file.bytes.length)
  }
}
