import { Fragment } from 'react'

// Keep joined emoji, flags, modifiers and keycaps together for font shaping.
export const emojiSequence = /((?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Emoji_Presentation}]\uFE0F?[\p{Emoji_Modifier}]?(?:\u200D[\p{Extended_Pictographic}\p{Emoji_Presentation}]\uFE0F?[\p{Emoji_Modifier}]?)*)(?:[\u{E0020}-\u{E007F}]+)?)/gu

export function GoChatEmojiText({ text }: { text: string }) {
  return <>{text.split(emojiSequence).map((part, index) => index % 2
    ? <span key={index} className="gochat-noto-emoji">{part}</span>
    : <Fragment key={index}>{part}</Fragment>)}</>
}
