export type GoChatLinkPart = { text: string; href?: string }

// Keep punctuation outside the link while retaining balanced parentheses in URLs.
export function goChatLinkParts(text: string): GoChatLinkPart[] {
  const pattern = /https?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+/gi
  const parts: GoChatLinkPart[] = []
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index!
    let label = match[0].replace(/[.,!?;:]+$/, '')
    while (label.endsWith(')') && (label.match(/\)/g)?.length ?? 0) > (label.match(/\(/g)?.length ?? 0)) label = label.slice(0, -1)
    try {
      const url = new URL(/^www\./i.test(label) ? 'https://' + label : label)
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) continue
      if (start > cursor) parts.push({ text: text.slice(cursor, start) })
      parts.push({ text: label, href: url.href })
      cursor = start + label.length
    } catch { /* Leave invalid URLs as ordinary text. */ }
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) })
  return parts
}

export function firstGoChatLink(text: string) {
  return goChatLinkParts(text).find(part => part.href)?.href
}
