import { Fragment } from 'react'
import type { GoChatMention } from '@/lib/gochat/mentions'

// Keep joined emoji, flags, modifiers and keycaps together for font shaping.
export const emojiSequence = /((?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Emoji_Presentation}]\uFE0F?[\p{Emoji_Modifier}]?(?:\u200D[\p{Extended_Pictographic}\p{Emoji_Presentation}]\uFE0F?[\p{Emoji_Modifier}]?)*)(?:[\u{E0020}-\u{E007F}]+)?)/gu

export function GoChatEmojiText({ text }: { text: string }) {
  return <>{text.split(emojiSequence).map((part, index) => index % 2
    ? <span key={index} className="gochat-noto-emoji">{part}</span>
    : <Fragment key={index}>{part}</Fragment>)}</>
}

export function GoChatMentionText({ text, mentions }: { text: string; mentions: GoChatMention[] }) {
  const chars = Array.from(text)
  const parts: React.ReactNode[] = []
  let cursor = 0
  for (const mention of mentions) {
    if (mention.start < cursor || mention.end > chars.length ||
      chars.slice(mention.start, mention.end).join('') !== '@' + mention.label) continue
    parts.push(<GoChatEmojiText key={cursor} text={chars.slice(cursor, mention.start).join('')}/>)
    parts.push(<span key={'mention-' + mention.start} data-mentioned-profile-id={mention.id ?? undefined}
      className="font-medium text-[#008069]">{'@' + mention.label}</span>)
    cursor = mention.end
  }
  parts.push(<GoChatEmojiText key="end" text={chars.slice(cursor).join('')}/>)
  return <>{parts}</>
}
