import type { Message } from '@/components/messages/MessagesView'

export function goChatLinks(body: string): string[] {
  const matches = body.match(/(?:https?:\/\/|\bwww\.)[^\s<>"']+/gi) ?? []
  return [...new Set(matches.flatMap(value => {
    const clean = value.replace(/[.,!?;:]+$/, '').replace(/\)$/, match =>
      (value.match(/\(/g)?.length ?? 0) < (value.match(/\)/g)?.length ?? 0) ? '' : match)
    try {
      const url = new URL(/^www\./i.test(clean) ? `https://${clean}` : clean)
      return ['http:', 'https:'].includes(url.protocol) ? [url.href] : []
    } catch { return [] }
  }))]
}

export function sharedGoChatContent(messages: Message[]) {
  const media: Message[] = [], docs: Message[] = []
  const links: { message: Message; url: string }[] = []
  for (const message of messages) {
    if (message.deletedAt || message.delivery || !['text', 'image', 'video', 'document'].includes(message.kind)) continue
    if ((message.kind === 'image' || message.kind === 'video') && message.attachmentPath) media.push(message)
    if (message.kind === 'document' && message.attachmentPath) docs.push(message)
    for (const url of goChatLinks(message.body || '')) links.push({ message, url })
  }
  return { media, docs, links }
}
