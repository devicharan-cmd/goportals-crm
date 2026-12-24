// Generate the local picker catalog from Unicode's emoji-test.txt on stdin.
import { readFileSync, writeFileSync } from 'node:fs'

const groups = {
  'Smileys & Emotion': 'Smileys & People', 'People & Body': 'Smileys & People',
  'Animals & Nature': 'Animals & Nature', 'Food & Drink': 'Food & Drink',
  'Travel & Places': 'Travel & Places', Activities: 'Activity', Objects: 'Objects',
  Symbols: 'Symbols', Flags: 'Flags',
}
const catalog = {}
let current
const variants = new Map()
for (const line of readFileSync(0, 'utf8').split(/\r?\n/)) {
  const group = line.match(/^# group: (.+)/)
  if (group) { current = groups[group[1]]; continue }
  const match = line.match(/; fully-qualified\s*#\s*(\S+)\s+E[\d.]+\s+(.+)/)
  if (!match || !current) continue
  const [, value, name] = match
  if (/\p{Emoji_Modifier}/u.test(value)) {
    const base = value.replace(/\p{Emoji_Modifier}/gu, '').replace(/\uFE0F/g, '')
    variants.set(base, [...(variants.get(base) ?? []), value])
    continue
  }
  ;(catalog[current] ??= []).push({ value, name })
}
for (const items of Object.values(catalog)) {
  for (const item of items) {
    const tones = variants.get(item.value.replace(/\uFE0F/g, ''))
    if (tones) item.tones = tones
  }
}
writeFileSync('lib/gochat/editor-emoji.json', JSON.stringify(catalog) + '\n')
