import { useState } from 'react'

const GROUPS: Record<string, string[]> = {
  Rostos: ['😀', '😄', '😂', '🤣', '😊', '😍', '🥰', '😎', '🤔', '😮', '😱', '😢', '😭', '😴', '🤯', '🥳'],
  Gestos: ['👍', '👎', '👏', '🙌', '🙏', '💪', '🤝', '✌️', '🤞', '👋', '🫶', '🤌'],
  Cinema: ['❤️', '💜', '🔥', '✨', '🎬', '🍿', '🎥', '🎉', '💯', '⭐', '👀', '🚀'],
}
const RECENTS_KEY = 'loveparty_chat_emojis'
const allowed = new Set(Object.values(GROUPS).flat())

function readRecents(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((emoji) => allowed.has(emoji)).slice(0, 12) : []
  } catch { return [] }
}

export default function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [category, setCategory] = useState('Rostos')
  const [recents, setRecents] = useState(readRecents)
  const emojis = category === 'Recentes' ? recents : GROUPS[category]
  return (
    <div role="dialog" aria-label="Escolher emoji" className="absolute bottom-full left-0 z-30 mb-2 w-full rounded-xl border border-white/15 bg-party-dark p-2 shadow-xl">
      <div className="mb-2 flex gap-1" role="group" aria-label="Categorias de emojis">
        {['Recentes', ...Object.keys(GROUPS)].map((name) => <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)} className={`flex-1 rounded-lg px-1 py-1.5 text-[10px] ${category === name ? 'bg-fuchsia-500/25 text-fuchsia-200' : 'text-white/55 hover:bg-white/10'}`}>{name}</button>)}
      </div>
      <div className="grid max-h-28 grid-cols-8 gap-1 overflow-auto">
        {emojis.map((emoji) => <button key={emoji} type="button" aria-label={`Inserir ${emoji}`} onClick={() => {
          const next = [emoji, ...recents.filter((item) => item !== emoji)].slice(0, 12)
          setRecents(next)
          try { localStorage.setItem(RECENTS_KEY, JSON.stringify(next)) } catch { /* armazenamento indisponível */ }
          onSelect(emoji)
        }} className="rounded-lg py-1 text-xl transition hover:bg-white/10 focus-visible:outline-fuchsia-400">{emoji}</button>)}
      </div>
      {!emojis.length && <p className="py-3 text-center text-xs text-white/40">Seus emojis recentes aparecerão aqui.</p>}
    </div>
  )
}
