// Offsets count Unicode code points, matching PostgreSQL character offsets.
export type GoChatMention = { id: string | null; label: string; start: number; end: number }

export function mentionOffset(text: string, utf16Offset: number) {
  return Array.from(text.slice(0, utf16Offset)).length
}

export function updateMentionOffsets(before: string, after: string, mentions: GoChatMention[]) {
  const old = Array.from(before), next = Array.from(after)
  let start = 0, suffix = 0
  while (start < old.length && start < next.length && old[start] === next[start]) start++
  while (suffix < old.length - start && suffix < next.length - start &&
    old[old.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++
  const oldEnd = old.length - suffix, delta = next.length - old.length
  return mentions.flatMap(mention => {
    const shifted = mention.end <= start ? mention : mention.start >= oldEnd
      ? { ...mention, start: mention.start + delta, end: mention.end + delta } : null
    return shifted && next.slice(shifted.start, shifted.end).join('') === '@' + shifted.label ? [shifted] : []
  })
}

export function trimMentionText(text: string, mentions: GoChatMention[]) {
  const leading = Array.from(text).length - Array.from(text.trimStart()).length
  const body = text.trim()
  const chars = Array.from(body)
  return { body, mentions: mentions.map(m => ({ ...m, start: m.start - leading, end: m.end - leading }))
    .filter(m => m.start >= 0 && chars.slice(m.start, m.end).join('') === '@' + m.label) }
}
