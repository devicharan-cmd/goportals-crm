export type GoChatEmojiItem = { value: string; name: string; variants?: string[] }
export type GoChatEmojiCatalog = Record<string, GoChatEmojiItem[]>

type NotoGroup = { group: string; emoji: { base: number[]; alternates: number[][]; shortcodes: string[] }[] }

const groupNames: Record<string, string> = {
  'Smileys and emotions': 'Smileys & People', People: 'Smileys & People',
  'Animals and nature': 'Animals & Nature', 'Food and drink': 'Food & Drink',
  'Travel and places': 'Travel & Places', 'Activities and events': 'Sports & Activities',
  Objects: 'Objects', Symbols: 'Symbols', Flags: 'Flags',
}

let catalogRequest: Promise<GoChatEmojiCatalog> | undefined

export function emojiVariantName(name: string, value: string): string {
  const tones = ['light skin tone', 'medium light skin tone', 'medium skin tone', 'medium dark skin tone', 'dark skin tone']
  const modifiers = [...new Set([...value].filter(char => /\p{Emoji_Modifier}/u.test(char))
    .map(char => tones[char.codePointAt(0)! - 0x1f3fb]).filter(Boolean))]
  const gender = /[👩👧👵🤶🧕♀]/u.test(value) ? 'woman female girl'
    : /[👨👦👴🎅♂]/u.test(value) ? 'man male boy' : ''
  const direction = value.includes('➡') ? 'facing right' : ''
  return [name, gender, direction, ...modifiers].filter(Boolean).join(' ')
}

export function loadNotoEmojiCatalog(): Promise<GoChatEmojiCatalog> {
  if (!catalogRequest) {
    catalogRequest = fetch('https://cdn.jsdelivr.net/gh/googlefonts/emoji-metadata@main/emoji_18_0_ordering.json')
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load emoji catalog')
        const groups = await response.json() as NotoGroup[]
        const catalog: GoChatEmojiCatalog = {}
        for (const group of groups) {
          const name = groupNames[group.group]
          if (!name) continue
          for (const item of group.emoji) {
            const value = String.fromCodePoint(...item.base)
            const variants = [...new Set(item.alternates.map(points => String.fromCodePoint(...points)))].filter(alternate => alternate !== value)
            ;(catalog[name] ??= []).push({ value, name: (item.shortcodes[0] ?? value).replace(/^:|:$/g, '').replace(/[-_]/g, ' '), variants })
          }
        }
        return catalog
      }).catch(error => { catalogRequest = undefined; throw error })
  }
  return catalogRequest
}
