// Limits are per file, in bytes. Images retain the existing 25 MiB limit.
export const GOCHAT_FILE_LIMITS = { image: 25 * 1024 ** 2, video: 100 * 1024 ** 2, document: 2 * 1024 ** 3 } as const
export type GoChatFileKind = keyof typeof GOCHAT_FILE_LIMITS
export type GoChatUploadMode = 'media' | 'document'

export function goChatClipboardImages(data: DataTransfer): File[] {
  const files = Array.from(data.items ?? []).filter(item => item.kind === 'file' && item.type.startsWith('image/'))
    .map(item => item.getAsFile()).filter((file): file is File => !!file)
  const images = files.length ? files : Array.from(data.files).filter(file => file.type.startsWith('image/'))
  return images.map((file, index) => {
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp' } as Record<string, string>)[file.type]
    if (!ext) return null
    return /\.(png|jpe?g|webp|avif|bmp)$/i.test(file.name) ? file
      : new File([file], `pasted-image-${Date.now()}-${index + 1}.${ext}`, { type: file.type })
  }).filter((file): file is File => !!file)
}

const media: Record<string, [GoChatFileKind, string]> = {
  jpg: ['image', 'image/jpeg'], jpeg: ['image', 'image/jpeg'], png: ['image', 'image/png'],
  webp: ['image', 'image/webp'], avif: ['image', 'image/avif'], bmp: ['image', 'image/bmp'],
  heic: ['image', 'image/heic'], heif: ['image', 'image/heif'], tif: ['image', 'image/tiff'], tiff: ['image', 'image/tiff'],
  mp4: ['video', 'video/mp4'], mov: ['video', 'video/quicktime'], webm: ['video', 'video/webm'],
  mkv: ['video', 'video/x-matroska'], avi: ['video', 'video/x-msvideo'], m4v: ['video', 'video/x-m4v'],
  mpg: ['video', 'video/mpeg'], mpeg: ['video', 'video/mpeg'], '3gp': ['video', 'video/3gpp'],
}
const documents: Record<string, string> = {
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  rtf: 'application/rtf', odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  json: 'application/json', xml: 'application/xml', sql: 'application/sql', md: 'text/markdown',
}

export const GOCHAT_DOCUMENT_ACCEPT = Object.keys(documents).map(ext => '.' + ext).join(',')
export const GOCHAT_MEDIA_ACCEPT = Object.keys(media).map(ext => '.' + ext).join(',')

export function goChatPickerTypes(mode: GoChatUploadMode) {
  const accept: Record<string, string[]> = {}
  if (mode === 'document') {
    for (const [ext, type] of Object.entries(documents)) (accept[type] ??= []).push('.' + ext)
  } else {
    for (const [ext, [, type]] of Object.entries(media)) (accept[type] ??= []).push('.' + ext)
  }
  return [{ description: mode === 'document' ? 'Documents' : 'Photos & videos', accept }]
}
const excluded = new Set(['gif','apng','webpanimated','tgs','ogg','oga','opus','mp3','wav','m4a','aac','flac','wma','aiff','aif','amr'])
const unsupportedMedia = new Set(['svg','svgz','ico','jxl','raw','dng','cr2','nef','psd','wmv','flv','mts','m2ts','ogv'])

export function describeGoChatFile(name: string, suppliedType = ''): { kind: GoChatFileKind; type: string } | null {
  if (!name || name.length > 255 || /[\x00-\x1f\x7f/\\]/.test(name)) return null
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const type = suppliedType.toLowerCase().split(';')[0]
  if (excluded.has(ext) || unsupportedMedia.has(ext) || type.startsWith('audio/') || type === 'image/gif') return null
  if (media[ext]) return { kind: media[ext][0], type: media[ext][1] }
  if (!documents[ext]) return null
  return { kind: 'document', type: documents[ext] }
}

export function describeGoChatSelection(name: string, type: string, mode: GoChatUploadMode) {
  const info = describeGoChatFile(name, type)
  const declaredMedia = /^(image|video)\//i.test(type)
  if (!info || (mode === 'document' && (info.kind !== 'document' || declaredMedia)) ||
    (mode === 'media' && info.kind === 'document')) return null
  return info
}

export function formatGoChatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${Math.ceil(bytes / 1024)} kB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1).replace(/\.0$/, '')} MB`
  return `${(bytes / 1024 ** 3).toFixed(1).replace(/\.0$/, '')} GB`
}
