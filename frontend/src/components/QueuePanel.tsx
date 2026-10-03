import { useState, type FormEvent } from 'react'
import { ListVideo, Play, Plus, ThumbsUp, Trash2 } from 'lucide-react'

export interface RoomMedia {
  id: number
  url: string
  type?: 'mp4' | 'youtube'
  videoId?: string | null
  title: string
  votes: number
}

interface QueuePanelProps {
  current: RoomMedia | null
  items: RoomMedia[]
  isHost: boolean
  canSuggest: boolean
  connected: boolean
  onAdd: (url: string, title: string) => void
  onVote: (mediaId: number) => void
  onRemove: (mediaId: number) => void
  onPlayNext: (mediaId: number) => void
}

export default function QueuePanel({ current, items, isHost, canSuggest, connected, onAdd, onVote, onRemove, onPlayNext }: QueuePanelProps) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!url.trim() || !connected) return
    onAdd(url.trim(), title.trim())
    setUrl('')
    setTitle('')
  }

  return (
    <section className="glass-card mt-4 p-4" aria-label="Fila de reprodução">
      <div className="mb-3 flex items-center gap-2">
        <ListVideo className="h-4 w-4 text-fuchsia-300" />
        <h2 className="text-sm font-semibold text-white">A seguir</h2>
        <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-xs text-white/60">{items.length}</span>
      </div>

      {current ? (
        <div className="mb-3 truncate rounded-lg border border-fuchsia-300/15 bg-fuchsia-300/5 px-3 py-2 text-xs text-white/70">
          <span className="mr-2 text-fuchsia-200">Tocando</span>{current.title}
        </div>
      ) : (
        <p className="mb-3 rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-white/45">Nenhum vídeo selecionado. Cole um link do YouTube e o anfitrião pode iniciar a reprodução.</p>
      )}

      {items.length ? <ol className="max-h-52 space-y-2 overflow-y-auto">
        {items.map((item, index) => (
          <li key={item.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-white/5 bg-white/[0.025] p-2">
            <span className="w-5 shrink-0 text-center text-xs text-white/35">{index + 1}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-white/80" title={item.title}>{item.title}</span>
            <button type="button" disabled={!connected} onClick={() => onVote(item.id)} aria-label={`Votar em ${item.title}`} title="Votar neste vídeo" className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-fuchsia-200 transition hover:bg-fuchsia-400/10 disabled:opacity-40">
              <ThumbsUp className="h-3.5 w-3.5" />{item.votes}
            </button>
            {isHost && <>
              <button type="button" disabled={!connected} onClick={() => onPlayNext(item.id)} title="Reproduzir este vídeo" aria-label={`Reproduzir ${item.title}`} className="rounded-md p-1.5 text-emerald-200 transition hover:bg-emerald-300/10 disabled:opacity-40"><Play className="h-3.5 w-3.5" /></button>
              <button type="button" disabled={!connected} onClick={() => onRemove(item.id)} title="Remover da fila" aria-label={`Remover ${item.title}`} className="rounded-md p-1.5 text-white/40 transition hover:bg-red-400/10 hover:text-red-200 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
            </>}
          </li>
        ))}
      </ol> : <p className="py-2 text-center text-xs text-white/35">A fila está vazia.</p>}

      {canSuggest && <form onSubmit={submit} className="mt-3 grid gap-2 border-t border-white/5 pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Cole o link do YouTube ou MP4" aria-label="Link de vídeo do YouTube ou MP4" maxLength={500} className="min-w-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white outline-none placeholder:text-white/35 focus:border-fuchsia-300/50" />
        <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Título (opcional)" aria-label="Título do vídeo (opcional)" maxLength={200} className="min-w-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white outline-none placeholder:text-white/35 focus:border-fuchsia-300/50" />
        <button type="submit" disabled={!connected || !url.trim()} className="inline-flex items-center justify-center gap-1 rounded-lg bg-fuchsia-400/15 px-3 py-2 text-xs font-medium text-fuchsia-100 transition hover:bg-fuchsia-400/25 disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Adicionar</button>
      </form>}
      <p className="mt-3 text-[11px] text-white/35">{canSuggest ? 'YouTube, youtu.be e Shorts são aceitos. MP4 direto também continua disponível.' : 'Convidados podem votar. Entre com uma conta para sugerir vídeos do YouTube.'}</p>
    </section>
  )
}
