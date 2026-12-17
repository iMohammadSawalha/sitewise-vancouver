export const typesBySuffix = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
  md: 'text/plain',
  csv: 'text/plain',
  json: 'text/plain',
  model3: 'text/plain',
  xml: 'text/plain',
}
export const acceptFiles = Object.keys(typesBySuffix)
  .map((ext) => '.' + ext)
  .join(',')
export const maxBytes = 8 * 1024 * 1024
export const maxFiles = 4
export function attachmentType(name) {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  return name.includes('.') && Object.hasOwn(typesBySuffix, ext)
    ? typesBySuffix[ext]
    : null
}
export const invalidFiles =
  'Choose up to 4 PDFs, PNG, JPEG, WebP or text workflows, 8 MB total.'
export const unreadable =
  'A file is unreadable or does not match its extension. Check it and try again.'
