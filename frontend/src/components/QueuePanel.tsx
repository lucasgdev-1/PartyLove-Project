import { useEffect, useState, type FormEvent } from 'react'
import { Check, Clapperboard, ExternalLink, HardDrive, Link2, ListVideo, Loader2, Play, Plus, Search, ShieldCheck, ThumbsUp, Trash2, Youtube } from 'lucide-react'
import { openGoogleDrivePicker } from '../services/googleDrivePicker'
import { parseVimeoUrl } from './vimeoMedia'
import { searchYouTube, type YouTubeSearchResult } from '../services/api'

export interface RoomMedia {
  id: number
  url: string | null
  type?: 'mp4' | 'youtube' | 'google_drive' | 'vimeo'
  videoId?: string | null
  addedBy?: string | null
  title: string
  votes: number
}

interface QueuePanelProps {
  mediaProvider: 'youtube' | 'mp4' | 'google_drive' | 'vimeo'
  current: RoomMedia | null
  currentDuration?: number
  items: RoomMedia[]
  isHost: boolean
  connected: boolean
  onVote: (mediaId: number) => void
  onRemove: (mediaId: number) => void
  onPlayNext: (mediaId: number) => void
  autoAdvance: boolean
  countdown: { mediaId: number; title: string; endsAt: number } | null
  onToggleAutoAdvance: (enabled: boolean) => void
  onCancelAutoAdvance: () => void
}

export default function QueuePanel({ mediaProvider, current, items, currentDuration = 0, isHost, connected, onVote, onRemove, onPlayNext, autoAdvance, countdown, onToggleAutoAdvance, onCancelAutoAdvance }: QueuePanelProps) {
  const youtubeRoom = mediaProvider === 'youtube'
  const vimeoRoom = mediaProvider === 'vimeo'
  const providerLabel = youtubeRoom ? 'YouTube' : mediaProvider === 'google_drive' ? 'Google Drive' : vimeoRoom ? 'Vimeo' : 'MP4'
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!countdown) return
    const interval = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(interval)
  }, [countdown])
  const secondsLeft = countdown ? Math.max(0, Math.ceil((countdown.endsAt - now) / 1000)) : 0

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
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {(youtubeRoom || vimeoRoom) && current?.url ? (
          <a href={current.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2.5 py-1.5 text-[10px] font-medium text-white/70 transition hover:border-fuchsia-300/30 hover:text-white">
            {youtubeRoom ? <Youtube className="h-3.5 w-3.5 text-red-300" /> : <Clapperboard className="h-3.5 w-3.5 text-sky-200" />}Abrir no {providerLabel}<ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] font-medium text-white/65">
            {youtubeRoom ? <Youtube className="h-3.5 w-3.5 text-red-300" /> : <Clapperboard className="h-3.5 w-3.5 text-fuchsia-200" />}
            Player {providerLabel}
          </span>
        )}
        {isHost && <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 text-[11px] font-medium transition focus-within:ring-2 focus-within:ring-fuchsia-300/45 ${autoAdvance ? 'border-emerald-300/25 bg-emerald-300/[0.08] text-emerald-100 shadow-[0_0_16px_rgba(52,211,153,.08)]' : 'border-white/10 bg-black/20 text-white/60 hover:border-fuchsia-300/20 hover:text-white/85'} ${!connected ? 'cursor-not-allowed opacity-45' : ''}`}>
          <input type="checkbox" checked={autoAdvance} disabled={!connected} onChange={(event) => onToggleAutoAdvance(event.target.checked)} className="sr-only" />
          <span aria-hidden="true" className={`relative h-4 w-7 rounded-full transition-colors ${autoAdvance ? 'bg-emerald-400/70' : 'bg-white/15'}`}><span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ${autoAdvance ? 'translate-x-3.5' : 'translate-x-0.5'}`} /></span>
          Avanço automático
        </label>}
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {countdown && <div role="status" aria-live="polite" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3.5 py-3">
          <span className="min-w-0 flex-1 text-xs text-amber-100">Próximo: <strong className="font-semibold">{countdown.title}</strong> em {secondsLeft} {secondsLeft === 1 ? 'segundo' : 'segundos'}.</span>
          {isHost && <button type="button" onClick={onCancelAutoAdvance} className="rounded-lg border border-amber-200/20 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-100/10">Cancelar</button>}
        </div>}
        <div className="mb-4">
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,.7)]" />
            Tocando agora
          </div>
          {current ? (
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-fuchsia-300/15 bg-fuchsia-300/[0.06] px-3.5 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fuchsia-300/10 text-fuchsia-200"><Play className="h-4 w-4 fill-current" /></span>
              <p className="truncate responsive-full-text min-w-0 flex-1 text-sm font-medium text-white/90" title={current.title}>{current.title}</p>
              {currentDuration > 0 && <span className="hidden shrink-0 text-xs tabular-nums text-fuchsia-200 sm:inline">{formatDuration(currentDuration)}</span>}
              <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-label="Vídeo atual" />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-4 text-center">
              <p className="text-sm text-white/65">A sessão ainda não começou</p>
              <p className="mt-1 text-xs text-white/35">Adicione um vídeo {youtubeRoom ? 'do YouTube' : vimeoRoom ? 'do Vimeo' : 'MP4'} para montar a fila.</p>
            </div>
          )}
        </div>

        <div className="mb-3 flex items-center gap-2">
          <h3 className="text-xs font-semibold text-white/75">Próximos vídeos</h3>
          <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] tabular-nums text-white/55">{items.length}</span>
          {items.length > 0 && <span className="ml-auto text-[10px] text-white/35">Vote no que quer assistir</span>}
        </div>

        {items.length ? (
          <ol className="party-scroll max-h-56 space-y-2 overflow-y-auto pr-1">
            {items.map((item, index) => (
              <li key={item.id} className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 transition hover:border-white/15 hover:bg-white/[0.045]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[11px] font-semibold tabular-nums text-white/45">{String(index + 1).padStart(2, '0')}</span>
                {item.videoId ? <img src={`https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/default.jpg`} alt="" loading="lazy" className="h-9 w-14 shrink-0 rounded-md border border-white/10 object-cover" /> : <span className="flex h-9 w-14 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-fuchsia-300/[0.06] text-[9px] font-semibold text-white/35">{vimeoRoom ? 'VIMEO' : mediaProvider === 'google_drive' ? 'DRIVE' : 'VÍDEO'}</span>}
                <div className="min-w-0 flex-1"><p className="truncate responsive-full-text text-xs font-medium text-white/80" title={item.title}>{item.title}</p>{item.addedBy && <p className="truncate responsive-full-text mt-0.5 text-[10px] text-white/35">Sugerido por {item.addedBy}</p>}</div>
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
  mediaProvider: 'youtube' | 'mp4' | 'google_drive' | 'vimeo'
  canSuggest: boolean
  connected: boolean
  onAdd: (url: string, title: string) => void
  onAddDrive: (fileId: string) => void
}

export function QueueAddPanel({ mediaProvider, canSuggest, connected, onAdd, onAddDrive }: QueueAddPanelProps) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [driveConsent, setDriveConsent] = useState(false)
  const [driveBusy, setDriveBusy] = useState(false)
  const [driveError, setDriveError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([])
  const [searchBusy, setSearchBusy] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [searchNotice, setSearchNotice] = useState('')
  const [searched, setSearched] = useState(false)
  const youtubeRoom = mediaProvider === 'youtube'
  const vimeoRoom = mediaProvider === 'vimeo'
  const providerLabel = youtubeRoom ? 'YouTube' : mediaProvider === 'google_drive' ? 'Google Drive' : vimeoRoom ? 'Vimeo' : 'MP4'
  const driveRoom = mediaProvider === 'google_drive'

  const [urlError, setUrlError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!url.trim() || !connected) return
    const vimeo = vimeoRoom ? parseVimeoUrl(url) : null
    if (vimeoRoom && !vimeo) {
      setUrlError('Cole um link válido de vídeo do Vimeo; lives e links de canal não são aceitos.')
      return
    }
    setUrlError('')
    onAdd(vimeo?.canonicalUrl ?? url.trim(), title.trim())
    setUrl('')
    setTitle('')
  }

  async function selectDriveVideos() {
    if (!connected || !driveConsent || driveBusy) return
    setDriveBusy(true)
    setDriveError('')
    try {
      const fileIds = await openGoogleDrivePicker({ multiSelect: true })
      fileIds.forEach(onAddDrive)
      if (fileIds.length) setDriveConsent(false)
    } catch (error) {
      setDriveError(error instanceof Error ? error.message : 'Não foi possível abrir o Google Drive.')
    } finally {
      setDriveBusy(false)
    }
  }

  async function handleYouTubeSearch(event: FormEvent) {
    event.preventDefault()
    if (searchQuery.trim().length < 2 || searchBusy) return
    setSearchBusy(true)
    setSearchError('')
    setSearchNotice('')
    setSearched(true)
    try {
      setSearchResults(await searchYouTube(searchQuery))
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Não foi possível buscar vídeos no YouTube.')
      setSearchResults([])
    } finally {
      setSearchBusy(false)
    }
  }

  function addSearchResult(video: YouTubeSearchResult) {
    onAdd(`https://www.youtube.com/watch?v=${video.id}`, video.title)
    setSearchNotice(`“${video.title}” foi adicionado à fila.`)
  }

  return (
    <section className="rounded-2xl border border-fuchsia-300/15 bg-gradient-to-br from-[#21112f] via-[#170d24] to-[#10091b] p-4 shadow-[0_12px_36px_rgba(0,0,0,.18)] sm:p-5 lg:flex-1" aria-label="Adicionar vídeo à fila">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-fuchsia-300/15 bg-fuchsia-300/10 text-fuchsia-200">
          {youtubeRoom ? <Youtube className="h-4 w-4 text-red-300" /> : driveRoom ? <HardDrive className="h-4 w-4 text-sky-200" /> : <Clapperboard className="h-4 w-4" />}
        </span>
        <h2 className="text-sm font-semibold text-white">Adicionar à fila</h2>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2 py-1 text-[10px] text-white/65">
          {youtubeRoom ? <Youtube className="h-3 w-3 text-red-300" /> : driveRoom ? <HardDrive className="h-3 w-3 text-sky-200" /> : <Clapperboard className="h-3 w-3 text-fuchsia-200" />}
          Somente {providerLabel}
        </span>
      </div>
      {driveRoom ? (
        canSuggest ? (
          <div className="space-y-3">
            <label className="flex cursor-pointer gap-2.5 rounded-xl border border-sky-300/15 bg-sky-300/[0.045] p-3 text-[11px] leading-relaxed text-white/60">
              <input type="checkbox" checked={driveConsent} onChange={(event) => setDriveConsent(event.target.checked)} className="mt-0.5 accent-fuchsia-500" />
              <span><ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-200" />Autorizo a cópia temporária dos vídeos selecionados para armazenamento privado e sua reprodução nesta sala. Confirmo que posso compartilhá-los; os arquivos serão removidos após o prazo configurado.</span>
            </label>
            {driveError && <p role="alert" className="rounded-lg border border-red-300/20 bg-red-300/[0.06] px-3 py-2 text-xs text-red-200">{driveError}</p>}
            <button type="button" disabled={!connected || !driveConsent || driveBusy} onClick={selectDriveVideos} className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-300/25 bg-sky-300/[0.08] px-4 py-3 text-xs font-semibold text-white/90 shadow-[0_8px_24px_rgba(56,189,248,.08)] transition hover:border-sky-300/45 hover:bg-sky-300/[0.13] disabled:cursor-not-allowed disabled:opacity-40">
              {driveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4 text-sky-200" />}
              {driveBusy ? 'Abrindo Google Drive…' : 'Escolher vídeos do Drive'}
            </button>
            <p className="text-[10px] leading-relaxed text-white/40">Selecione um ou mais vídeos. Eles serão preparados e adicionados à fila da sessão.</p>
          </div>
        ) : (
          <p className="rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-xs leading-5 text-white/50">Entre com uma conta para adicionar vídeos do Google Drive.</p>
        )
      ) : canSuggest ? (
        <>
        {youtubeRoom && <div className="mb-4 space-y-3 rounded-xl border border-red-300/10 bg-red-300/[0.035] p-3.5">
          <form onSubmit={handleYouTubeSearch} className="space-y-2.5">
            <label htmlFor="queue-youtube-search" className="block text-xs font-semibold text-white/75">Buscar vídeos no YouTube</label>
            <div className="flex gap-2"><input id="queue-youtube-search" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} minLength={2} maxLength={100} placeholder="Nome do vídeo, música ou canal" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-fuchsia-300/40" /><button type="submit" disabled={searchBusy || searchQuery.trim().length < 2} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-fuchsia-300/20 bg-fuchsia-300/[0.08] px-3 py-2 text-xs font-semibold text-fuchsia-100 transition hover:bg-fuchsia-300/[0.14] disabled:opacity-45">{searchBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}{searchBusy ? 'Buscando' : 'Buscar'}</button></div>
          </form>
          {searchError && <p role="alert" className="rounded-lg border border-amber-300/15 bg-amber-300/[0.05] px-2.5 py-2 text-[11px] text-amber-100">{searchError}</p>}
          {searchNotice && <p role="status" className="text-[11px] text-emerald-200">{searchNotice}</p>}
          {searched && !searchBusy && !searchError && <div className="party-scroll max-h-56 space-y-1.5 overflow-y-auto pr-1" aria-label="Resultados da busca no YouTube">{searchResults.length ? searchResults.map((video) => <div key={video.id} className="flex min-w-0 items-center gap-2.5 rounded-lg border border-white/[0.07] bg-black/15 p-2"><img src={video.thumbnail} alt="" loading="lazy" className="h-10 w-16 shrink-0 rounded-md object-cover" /><div className="min-w-0 flex-1"><p className="line-clamp-2 text-[11px] font-medium text-white/85" title={video.title}>{video.title}</p><p className="truncate text-[10px] text-white/40">{video.channel}</p></div><button type="button" disabled={!connected} onClick={() => addSearchResult(video)} aria-label={`Adicionar ${video.title} à fila`} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-fuchsia-300/15 px-2 py-1.5 text-[10px] font-semibold text-fuchsia-100 hover:bg-fuchsia-300/10 disabled:opacity-40"><Plus className="h-3 w-3" />Adicionar</button></div>) : <p className="py-3 text-center text-xs text-white/45">Nenhum resultado encontrado.</p>}</div>}
        </div>}
        <form onSubmit={submit} className="space-y-2.5">
          <label className="relative block">
            <span className="sr-only">Link do vídeo</span>
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input type="url" value={url} onChange={(event) => { setUrl(event.target.value); setUrlError('') }} placeholder={youtubeRoom ? 'Cole o link do vídeo do YouTube aqui' : vimeoRoom ? 'Cole o link do vídeo do Vimeo aqui' : 'Cole a URL direta do vídeo MP4'} aria-label={`Link de vídeo ${providerLabel}`} maxLength={500} className="w-full rounded-xl border border-white/10 bg-white/[0.055] py-3 pl-10 pr-3 text-xs text-white outline-none transition placeholder:text-white/35 focus:border-fuchsia-300/50 focus:bg-white/[0.08]" />
          </label>
          <label className="relative block">
            <span className="sr-only">Título opcional</span>
            <ListVideo className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Título (opcional)" aria-label="Título do vídeo (opcional)" maxLength={200} className="w-full rounded-xl border border-white/10 bg-white/[0.055] py-3 pl-10 pr-3 text-xs text-white outline-none transition placeholder:text-white/35 focus:border-fuchsia-300/50 focus:bg-white/[0.08]" />
          </label>
          {urlError && <p role="alert" className="rounded-lg border border-amber-300/20 bg-amber-300/[.06] px-3 py-2 text-xs text-amber-100">{urlError}</p>}
          <button type="submit" disabled={!connected || !url.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-party-gradient px-4 py-3 text-xs font-semibold text-white shadow-[0_8px_24px_rgba(201,64,191,.22)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4" />Adicionar à fila</button>
          <p className="flex items-start gap-1.5 pt-0.5 text-[10px] leading-relaxed text-white/40"><span aria-hidden="true">ⓘ</span>{youtubeRoom ? 'Busque acima ou cole um link de vídeo, Shorts ou youtu.be. Links de MP4 não funcionam nesta sessão.' : vimeoRoom ? 'Use um vídeo público ou não listado que permita incorporação. Lives não são aceitas.' : 'Use uma URL direta terminada em .mp4. Links do YouTube não funcionam nesta sessão.'}</p>
        </form>
        </>
      ) : (
        <p className="text-xs leading-relaxed text-white/45">Entre com uma conta para sugerir vídeos; qualquer participante pode votar.</p>
      )}
    </section>
  )
}
