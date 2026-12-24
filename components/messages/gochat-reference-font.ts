export const goChatReferenceFont = {
  className: 'gochat-reference-font',
  style: { fontFamily: 'Roboto, Arial, sans-serif' },
}

// Keep the chat text face first and use Noto for emoji glyphs in editable fields.
export const goChatInputFontFamily = `${goChatReferenceFont.style.fontFamily.split(',')[0]}, "Noto Color Emoji", ${goChatReferenceFont.style.fontFamily}`
