'use client'

import { useEffect, useRef, useState } from 'react'
import { Activity, Car, Cat, Clock, Coffee, Flag, Hash, Lightbulb, Search, Smile, Trophy } from 'lucide-react'

const groups = [
  { name: 'Recent', icon: Clock, emoji: '' },
  { name: 'Smileys & People', icon: Smile, emoji: '😀 😃 😄 😁 😆 😅 😂 🤣 🥲 ☺️ 😊 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 🙂‍↕️ 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🫢 🫡 🤫 🫠 🙄 😬 😴 👋 ✋ 👌 ✌️ 🤞 👍 👎 👏 🙌 🤝 🙏 💪 🫶' },
  { name: 'Animals & Nature', icon: Cat, emoji: '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦋 🐝 🐢 🐬 🐳 🐟 🌸 🌹 🌻 🌷 🌱 🌲 🌴 🍀 ☀️ 🌙 ⭐ 🌈 🔥' },
  { name: 'Food & Drink', icon: Coffee, emoji: '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥑 🍅 🥕 🌽 🍞 🧀 🍔 🍟 🍕 🌭 🌮 🍜 🍣 🍚 🍰 🎂 🍫 🍿 ☕ 🍵 🥂 🍺 🧃' },
  { name: 'Activity', icon: Trophy, emoji: '⚽ 🏀 🏈 ⚾ 🎾 🏐 🏏 🏓 🏸 🥊 🏆 🥇 🎯 🎮 🎲 🎭 🎨 🎵 🎤 🎸 🎉 🎊 🎈 🎁' },
  { name: 'Travel & Places', icon: Car, emoji: '🚗 🚕 🚌 🚎 🏎️ 🚓 🚑 🚒 🚲 🛵 🚆 ✈️ 🚀 🚁 ⛵ 🏠 🏢 🏥 🏫 🏖️ 🏔️ 🌍 🌆' },
  { name: 'Objects', icon: Lightbulb, emoji: '⌚ 📱 💻 ⌨️ 🖥️ 📷 📸 📞 💡 🔦 📚 📝 📎 ✂️ 🔒 🔑 💰 💳 📦 📅 📌' },
  { name: 'Symbols', icon: Hash, emoji: '❤️ 🩷 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💖 💯 ✅ ❌ ❓ ❗ ⚠️ ♻️ ➕ ➖ ✨ ⭐' },
  { name: 'Flags', icon: Flag, emoji: '🏳️ 🏴 🏁 🚩 🇮🇳 🇺🇸 🇬🇧 🇨🇦 🇦🇺 🇦🇪 🇩🇪 🇫🇷 🇯🇵 🇨🇳 🇧🇷 🇿🇦' },
]
const keywords: Record<string, string> = {
  '😀': 'grin happy smile', '😂': 'laugh tears joy', '🤣': 'laugh rolling', '😊': 'happy smile',
  '😍': 'love heart eyes', '🥰': 'love hearts', '😢': 'sad cry tear', '😭': 'cry sob',
  '👍': 'thumbs up like', '👎': 'thumbs down dislike', '🙏': 'pray thanks',
  '❤️': 'red heart love', '🔥': 'fire hot', '🎉': 'party celebration', '💻': 'laptop computer',
  '🐶': 'dog puppy', '🐱': 'cat kitten', '🍕': 'pizza', '☕': 'coffee', '✅': 'check done',
}

export function GoChatEditorEmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem('gochat-recent-editor-emoji') ?? '[]') as string[]) } catch {}
  }, [])
  const sections = useRef<(HTMLElement | null)[]>([])
  function choose(emoji: string) {
    try { localStorage.setItem('gochat-recent-editor-emoji', JSON.stringify([emoji, ...recent.filter(e => e !== emoji)].slice(0, 24))) } catch {}
    onSelect(emoji)
  }
  return <div className="gochat-editor-emoji-picker" role="dialog" aria-label="Choose emoji">
    <div className="gochat-editor-emoji-tabs">
      {groups.map(({ name, icon: Icon }, i) => <button type="button" key={name} aria-label={name}
        aria-pressed={!query && active === i} onClick={() => {
          setQuery(''); setActive(i)
          requestAnimationFrame(() => sections.current[i]?.scrollIntoView({ block: 'nearest' }))
        }}><Icon size={20}/></button>)}
    </div>
    <label className="gochat-editor-emoji-search"><Search size={18}/><input aria-label="Search emoji"
      placeholder="Search emoji" value={query} onChange={e => setQuery(e.target.value)}/></label>
    <div className="gochat-editor-emoji-scroll">
      {groups.map(({ name, emoji }, i) => {
        const items = i === 0 ? recent : emoji.split(' ')
        const filtered = query.trim() ? items.filter(e => (keywords[e] ?? '').includes(query.toLowerCase().trim()) || e.includes(query.trim()) || name.toLowerCase().includes(query.toLowerCase().trim())) : items
        if (!filtered.length) return null
        return <section key={name} ref={el => { sections.current[i] = el }}>
          <h3>{name}</h3>
          <div className="gochat-editor-emoji-grid">
            {filtered.map(e => <button type="button" key={e} aria-label={e} onClick={() => choose(e)}>{e}</button>)}
          </div>
        </section>
      })}
    </div>
  </div>
}
