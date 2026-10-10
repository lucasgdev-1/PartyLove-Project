import { useState, type FormEvent } from 'react'
import { Check, Clapperboard, ExternalLink, Link2, ListVideo, Play, Plus, ThumbsUp, Trash2, Youtube } from 'lucide-react'

export interface RoomMedia {
  id: number
  url: string | null
  type?: 'mp4' | 'youtube' | 'google_drive'
  videoId?: string | null
  title: string
  votes: number
}

interface QueuePanelProps {
  mediaProvider: 'youtube' | 'mp4' | 'google_drive'
  current: RoomMedia | null
  currentDuration?: number
  items: RoomMedia[]
  isHost: boolean
  connected: boolean
  onVote: (mediaId: number) => void
  onRemove: (mediaId: number) => void
  onPlayNext: (mediaId: number) => void
}

export default function QueuePanel({ mediaProvider, current, items, currentDuration = 0, isHost, connected, onVote, onRemove, onPlayNext }: QueuePanelProps) {
  const youtubeRoom = mediaProvider === 'youtube'
  const providerLabel = youtubeRoom ? 'YouTube' : mediaProvider === 'google_drive' ? 'Google Drive' : 'MP4'

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#1c102b] via-[#130b20] to-[#0d0716] shadow-[0_16px_50px_rgba(0,0,0,0.18)] lg:flex-1" aria-label="Fila de reprodução">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] px-4 py-4 sm:px-5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-fuchsia-300/15 bg-fuchsia-400/10 text-fuchsia-200">
          <ListVideo className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-white">Fila da sessão</h2>
          <p className="mt-0.5 text-xs text-white/45">Organizem juntos o que vem depois</p>
        </div>
        {youtubeRoom && current?.url ? (
          <a href={current.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2.5 py-1.5 text-[10px] font-medium text-white/70 transition hover:border-fuchsia-300/30 hover:text-white">
            <Youtube className="h-3.5 w-3.5 text-red-300" />Abrir no YouTube<ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] font-medium text-white/65">
            {youtubeRoom ? <Youtube className="h-3.5 w-3.5 text-red-300" /> : <Clapperboard className="h-3.5 w-3.5 text-fuchsia-200" />}
            Player {providerLabel}
          </span>
        )}
      </div>

      <div className="p-4 sm:p-5">
        <div className="mb-4">
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,.7)]" />
            Tocando agora
          </div>
          {current ? (
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-fuchsia-300/15 bg-fuchsia-300/[0.06] px-3.5 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fuchsia-300/10 text-fuchsia-200"><Play className="h-4 w-4 fill-current" /></span>
              <p className="min-w-0 flex-1 truncate text-sm font-medium text-white/90" title={current.title}>{current.title}</p>
              {currentDuration > 0 && <span className="hidden shrink-0 text-xs tabular-nums text-fuchsia-200 sm:inline">{formatDuration(currentDuration)}</span>}
              <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-label="Vídeo atual" />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-4 text-center">
              <p className="text-sm text-white/65">A sessão ainda não começou</p>
              <p className="mt-1 text-xs text-white/35">Adicione um vídeo {youtubeRoom ? 'do YouTube' : 'MP4'} para montar a fila.</p>
            </div>
          )}
        </div>

        <div className="mb-3 flex items-center gap-2">
          <h3 className="text-xs font-semibold text-white/75">Próximos vídeos</h3>
          <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] tabular-nums text-white/55">{items.length}</span>
          {items.length > 0 && <span className="ml-auto text-[10px] text-white/35">Vote no que quer assistir</span>}
        </div>

        {items.length ? (
          <ol className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {items.map((item, index) => (
              <li key={item.id} className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 transition hover:border-white/15 hover:bg-white/[0.045]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[11px] font-semibold tabular-nums text-white/45">{String(index + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/80" title={item.title}>{item.title}</span>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" disabled={!connected} onClick={() => onVote(item.id)} aria-label={`Votar em ${item.title}`} title="Votar neste vídeo" className="flex items-center gap-1 rounded-lg border border-fuchsia-300/10 px-2 py-1.5 text-[11px] text-fuchsia-100/80 transition hover:border-fuchsia-300/30 hover:bg-fuchsia-300/10 disabled:opacity-40">
                    <ThumbsUp className="h-3.5 w-3.5" />{item.votes}
                  </button>
                  {isHost && <>
                    <button type="button" disabled={!connected} onClick={() => onPlayNext(item.id)} title="Reproduzir este vídeo" aria-label={`Reproduzir ${item.title}`} className="rounded-lg p-1.5 text-emerald-200/80 transition hover:bg-emerald-300/10 hover:text-emerald-200 disabled:opacity-40"><Play className="h-3.5 w-3.5" /></button>
                    <button type="button" disabled={!connected} onClick={() => onRemove(item.id)} title="Remover da fila" aria-label={`Remover ${item.title}`} className="rounded-lg p-1.5 text-white/35 transition hover:bg-red-400/10 hover:text-red-200 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                  </>}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-xl bg-white/[0.025] px-3 py-3 text-center text-xs text-white/35">A fila está vazia por enquanto.</p>
        )}

      </div>
    </section>
  )
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = Math.floor(seconds % 60)
  return `${minutes}:${String(remainder).padStart(2, '0')}`
}

interface QueueAddPanelProps {
  mediaProvider: 'youtube' | 'mp4' | 'google_drive'
  canSuggest: boolean
  connected: boolean
  onAdd: (url: string, title: string) => void
}

export function QueueAddPanel({ mediaProvider, canSuggest, connected, onAdd }: QueueAddPanelProps) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const youtubeRoom = mediaProvider === 'youtube'
  const providerLabel = youtubeRoom ? 'YouTube' : mediaProvider === 'google_drive' ? 'Google Drive' : 'MP4'
  const driveRoom = mediaProvider === 'google_drive'

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!url.trim() || !connected) return
    onAdd(url.trim(), title.trim())
    setUrl('')
    setTitle('')
  }

  return (
    <section className="rounded-2xl border border-fuchsia-300/15 bg-gradient-to-br from-[#21112f] via-[#170d24] to-[#10091b] p-4 shadow-[0_12px_36px_rgba(0,0,0,.18)] sm:p-5 lg:flex-1" aria-label="Adicionar vídeo à fila">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-fuchsia-300/15 bg-fuchsia-300/10 text-fuchsia-200">
          {youtubeRoom ? <Youtube className="h-4 w-4 text-red-300" /> : <Clapperboard className="h-4 w-4" />}
        </span>
        <h2 className="text-sm font-semibold text-white">Adicionar à fila</h2>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2 py-1 text-[10px] text-white/65">
          {youtubeRoom ? <Youtube className="h-3 w-3 text-red-300" /> : <Clapperboard className="h-3 w-3 text-fuchsia-200" />}
          Somente {providerLabel}
        </span>
      </div>
      {driveRoom ? (
        <p className="rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-xs leading-5 text-white/50">A fila de vídeos do Google Drive ainda não está disponível nesta sala.</p>
      ) : canSuggest ? (
        <form onSubmit={submit} className="space-y-2.5">
          <label className="relative block">
            <span className="sr-only">Link do vídeo</span>
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder={youtubeRoom ? 'Cole o link do vídeo do YouTube aqui' : 'Cole a URL direta do vídeo MP4'} aria-label={`Link de vídeo ${providerLabel}`} maxLength={500} className="w-full rounded-xl border border-white/10 bg-white/[0.055] py-3 pl-10 pr-3 text-xs text-white outline-none transition placeholder:text-white/35 focus:border-fuchsia-300/50 focus:bg-white/[0.08]" />
          </label>
          <label className="relative block">
            <span className="sr-only">Título opcional</span>
            <ListVideo className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Título (opcional)" aria-label="Título do vídeo (opcional)" maxLength={200} className="w-full rounded-xl border border-white/10 bg-white/[0.055] py-3 pl-10 pr-3 text-xs text-white outline-none transition placeholder:text-white/35 focus:border-fuchsia-300/50 focus:bg-white/[0.08]" />
          </label>
          <button type="submit" disabled={!connected || !url.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-party-gradient px-4 py-3 text-xs font-semibold text-white shadow-[0_8px_24px_rgba(201,64,191,.22)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4" />Adicionar à fila</button>
          <p className="flex items-start gap-1.5 pt-0.5 text-[10px] leading-relaxed text-white/40"><span aria-hidden="true">ⓘ</span>{youtubeRoom ? 'Use um link de vídeo, Shorts ou youtu.be. Links de MP4 não funcionam nesta sessão.' : 'Use uma URL direta terminada em .mp4. Links do YouTube não funcionam nesta sessão.'}</p>
        </form>
      ) : (
        <p className="text-xs leading-relaxed text-white/45">Entre com uma conta para sugerir vídeos; qualquer participante pode votar.</p>
      )}
    </section>
  )
}
