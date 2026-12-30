import type { Message } from '@/components/messages/MessagesView'

const encoder = new TextEncoder()
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

// A ZIP archive using the standard stored (uncompressed) format.
function textZip(files: Record<string, string>): Blob {
  const locals: Uint8Array<ArrayBuffer>[] = []
  const central: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const filename = encoder.encode(name)
    const data = encoder.encode(content)
    const crc = crc32(data)
    const local = new Uint8Array(30 + filename.length)
    const l = new DataView(local.buffer)
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true)
    l.setUint16(6, 0x800, true); l.setUint16(12, 0x21, true)
    l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true)
    l.setUint16(26, filename.length, true); local.set(filename, 30)
    const entry = new Uint8Array(46 + filename.length)
    const e = new DataView(entry.buffer)
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true)
    e.setUint16(8, 0x800, true); e.setUint16(14, 0x21, true)
    e.setUint32(16, crc, true); e.setUint32(20, data.length, true); e.setUint32(24, data.length, true)
    e.setUint16(28, filename.length, true); e.setUint32(42, offset, true); entry.set(filename, 46)
    locals.push(local, data); central.push(entry)
    offset += local.length + data.length
    if (offset > 0xffffffff) throw new Error('Chat export is too large.')
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const e = new DataView(end.buffer)
  e.setUint32(0, 0x06054b50, true)
  e.setUint16(8, central.length, true); e.setUint16(10, central.length, true)
  e.setUint32(12, centralSize, true); e.setUint32(16, offset, true)
  return new Blob([...locals, ...central, end], { type: 'application/zip' })
}

export function exportChatArchive(title: string, messages: Message[], viewerId: string, notice: (message: Message) => string) {
  const now = new Date()
  const txt: string[] = []
  const exportDay = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const exportTime = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const md = [`# GoChat Chat Export: ${title}`, '', `Export date: ${exportDay} at ${exportTime}`, '', '---', '']
  let day = ''
  for (const message of messages) {
    const date = new Date(message.createdAt)
    const dateLabel = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    if (dateLabel !== day) { day = dateLabel; md.push(`## ${day}`, '') }
    const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const dateStamp = `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear()).slice(-2)}`
    const hour = date.getHours()
    const timeStamp = `${hour % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
    const name = message.senderId === viewerId ? 'You' : message.senderName || 'Unknown'
    const mediaKind = message.kind === 'image' ? 'image' : message.kind === 'video' ? 'video'
      : message.kind === 'audio' ? 'audio' : 'document'
    const body = message.deletedAt ? 'This message was deleted' : message.kind === 'system'
      ? notice(message)
      : [message.attachmentPath || message.attachmentName ? `<${mediaKind} omitted>` : '', message.body].filter(Boolean).join('\n')
    txt.push(`[${dateStamp}, ${timeStamp}] ${message.kind === 'system' ? `- ${body}` : `${name}: ${body}`}`)
    const mediaLabel = mediaKind[0].toUpperCase() + mediaKind.slice(1)
    const markdownBody = !message.deletedAt && message.kind !== 'system' && (message.attachmentPath || message.attachmentName)
      ? [`[${mediaLabel}]`, mediaKind === 'document' ? message.attachmentName : '', message.body].filter(Boolean).join(' ')
      : body
    md.push(message.kind === 'system' ? `[${time}] __${body}__` : `[${time}] **${name}:** ${markdownBody}`, '')
  }
  const url = URL.createObjectURL(textZip({ 'chat.txt': txt.join('\n'), 'chat.md': md.join('\n') }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'GoChat'}.zip`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
