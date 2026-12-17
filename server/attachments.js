import {
  attachmentType,
  maxBytes,
  maxFiles,
  invalidFiles,
  unreadable,
} from '../shared/attachments.js'

export function attachmentParts(files) {
  if (!Array.isArray(files) || files.length > maxFiles)
    throw Error(invalidFiles)
  let total = 0
  return files.map((file) => {
    const { name, data } = file ?? {}
    if (
      typeof name !== 'string' ||
      name.length > 255 ||
      /[\x00-\x1f/\\]/.test(name) ||
      typeof data !== 'string'
    )
      throw Error(unreadable)
    const mime = attachmentType(name)
    if (!mime) throw Error(invalidFiles)
    const bytes = Buffer.from(data, 'base64')
    if (!bytes.length || bytes.toString('base64') !== data)
      throw Error(unreadable)
    total += bytes.length
    if (total > maxBytes) throw Error(invalidFiles)
    const prefix = bytes.subarray(0, 12).toString('hex')
    const url = 'data:' + mime + ';base64,' + data
    if (mime === 'application/pdf') {
      if (!prefix.startsWith('255044462d')) throw Error(unreadable)
      return { type: 'input_file', filename: name, file_data: url }
    }
    if (mime === 'text/plain') {
      if (bytes.length > 128 * 1024 || bytes.includes(0))
        throw Error('Text workflows must be UTF-8 and under 128 KB each.')
      let text
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        throw Error(unreadable)
      }
      return {
        type: 'input_text',
        text: JSON.stringify({ attachment: name, document: text }),
      }
    }
    if (!(
      (mime === 'image/png' && prefix.startsWith('89504e470d0a1a0a')) ||
      (mime === 'image/jpeg' && prefix.startsWith('ffd8ff')) ||
      (mime === 'image/webp' &&
        prefix.startsWith('52494646') &&
        prefix.endsWith('57454250'))
    ))
      throw Error(unreadable)
    return { type: 'input_image', image_url: url, detail: 'high' }
  })
}
