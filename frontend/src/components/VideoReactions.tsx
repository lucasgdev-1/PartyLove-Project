export const QUICK_REACTIONS = ['😂', '❤️', '🔥', '👏', '😮', '😢']

export interface FloatingReaction {
  id: string
  emoji: string
  username: string
  createdAt: number
}

interface VideoReactionsProps {
  reactions: FloatingReaction[]
  hidden: boolean
  onReact: (emoji: string) => void
  enabled: boolean
}

function positionFromId(id: string): number {
  let hash = 0
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) | 0
  return 18 + (Math.abs(hash) % 64)
}

export default function VideoReactions({ reactions, hidden, onReact, enabled }: VideoReactionsProps) {
  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-live="off" aria-label="Reações recentes">
        {!hidden && reactions.map((reaction) => (
          <div key={reaction.id} className="absolute bottom-16 -translate-x-1/2" style={{ left: `${positionFromId(reaction.id)}%` }}>
            <div className="reaction-float flex flex-col items-center">
              <span className="rounded-full border border-white/15 bg-black/65 px-3 py-1 text-3xl shadow-lg backdrop-blur-sm">{reaction.emoji}</span>
              <span className="mt-1 max-w-28 truncate rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white/80">{reaction.username}</span>
            </div>
          </div>
        ))}
      </div>
      <div role="group" aria-label="Reagir ao vídeo" className="pointer-events-none absolute bottom-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-black/55 p-1 opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
        {QUICK_REACTIONS.map((emoji) => <button key={emoji} type="button" onClick={() => onReact(emoji)} disabled={!enabled} aria-label={`Reagir com ${emoji}`} className="flex h-8 w-8 items-center justify-center rounded-full text-lg transition hover:scale-125 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 disabled:opacity-40 motion-reduce:transform-none">{emoji}</button>)}
      </div>
    </>
  )
}
