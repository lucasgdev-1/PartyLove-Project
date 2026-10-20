import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Clapperboard, Cloud, Film, Globe2, Loader2, LockKeyhole, Search, Tv, UsersRound, Video, X, Radio, ArrowDownWideNarrow } from 'lucide-react'
import { getPublicRooms, type PublicRoom } from '../services/api'
import { filterAndSortPublicRooms, type MediaFilter } from './publicRoomsFilter'
import StyledSelect from './StyledSelect'

type RoomTab = 'public' | 'private'

const mediaFilters: { id: MediaFilter; label: string; icon: typeof Film }[] = [
  { id: 'all', label: 'Todas', icon: Clapperboard },
  { id: 'youtube', label: 'YouTube', icon: Tv },
  { id: 'vimeo', label: 'Vimeo', icon: Video },
  { id: 'mp4', label: 'Google Drive · MP4', icon: Cloud },
]

export default function PublicRooms() {
  const navigate = useNavigate()
  const [rooms, setRooms] = useState<PublicRoom[]>([])
  const [tab, setTab] = useState<RoomTab>('public')
  const [filter, setFilter] = useState<MediaFilter>('all')
  const [query, setQuery] = useState('')
  const [onlyPlaying, setOnlyPlaying] = useState(false)
  const [order, setOrder] = useState<'activity' | 'recent'>('activity')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadVersion, setReloadVersion] = useState(0)

  useEffect(() => {
    let disposed = false
    let request: AbortController | null = null

    const load = async (initial = false) => {
      request?.abort()
      request = new AbortController()
      if (initial) setLoading(true)
      try {
        const nextRooms = await getPublicRooms(request.signal)
        if (!disposed) {
          setRooms(nextRooms)
          setError('')
        }
      } catch (err) {
        if (!disposed && !(err instanceof DOMException && err.name === 'AbortError')) {
          setError('Não foi possível carregar as salas agora.')
        }
      } finally {
        if (!disposed && initial) setLoading(false)
      }
    }

    void load(true)
    const interval = window.setInterval(() => void load(), 15000)
    return () => {
      disposed = true
      request?.abort()
      window.clearInterval(interval)
    }
  }, [reloadVersion])

  const filteredRooms = useMemo(() => {
    return filterAndSortPublicRooms(rooms, { filter, query, onlyPlaying, order })
  }, [filter, onlyPlaying, order, query, rooms])

  return (
    <section id="salas-publicas" className="relative overflow-hidden border-y border-white/[0.06] py-4">
      <style>{`
        .public-rooms-container { width: 100%; padding-left: max(24px, 13.55vw); padding-right: max(24px, 9.5vw); }
        .public-rooms-header { display: flex; flex-direction: column; gap: 20px; }
        .public-rooms-controls { display: flex; flex-direction: column; gap: 16px; }
        @media (max-width: 1199px) {
          .public-rooms-container { padding-inline: max(24px, 7vw); }
        }
        @media (max-width: 767px) {
          .public-rooms-container { padding-inline: 24px; }
        }
        @media (min-width: 1921px) {
          .public-rooms-container { max-width: 1440px; margin-inline: auto; padding-inline: 32px; }
        }
        @media (min-width: 1280px) {
          .public-rooms-header { display: grid; grid-template-columns: minmax(0, 46%) minmax(0, 1fr); align-items: end; gap: 24px; }
          .public-rooms-controls { align-items: flex-end; }
          .public-rooms-filters { display: flex; align-items: center; justify-content: flex-end; gap: 12px; width: 100%; }
        }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_10%_15%,rgba(168,85,247,.10),transparent_40%),radial-gradient(ellipse_at_90%_75%,rgba(59,130,246,.08),transparent_38%)]" />
      <div className="public-rooms-container relative">
        <div className="flex flex-col gap-6">
          <div className="public-rooms-header">
            <div className="max-w-2xl">
              <p className="text-[10px] font-semibold uppercase leading-[14px] tracking-[0.24em] text-white/40">Explore e entre agora</p>
              <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Salas <span className="text-gradient">públicas</span>
              </h2>
              <p className="mt-1 text-base font-semibold leading-5 text-white/80">Qualquer pessoa pode entrar, sem convite e sem código.</p>
              <p className="mt-0.5 text-sm leading-5 text-white/55">Descubra salas incríveis e assista junto com outras pessoas agora mesmo.</p>
            </div>

            <div className="public-rooms-controls">
            <div role="tablist" aria-label="Tipo de sala" className="inline-flex w-fit rounded-full border border-white/[0.09] bg-black/20 p-1">
              <button type="button" role="tab" aria-selected={tab === 'public'} onClick={() => setTab('public')} className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition ${tab === 'public' ? 'bg-party-gradient text-white shadow-[0_6px_24px_rgba(217,70,239,.25)]' : 'text-white/60 hover:text-white'}`}>
                <Globe2 className="h-4 w-4" /> Públicas
              </button>
              <button type="button" role="tab" aria-selected={tab === 'private'} onClick={() => setTab('private')} className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition ${tab === 'private' ? 'bg-party-gradient text-white shadow-[0_6px_24px_rgba(217,70,239,.25)]' : 'text-white/60 hover:text-white'}`}>
                <LockKeyhole className="h-4 w-4" /> Privadas
              </button>
            </div>
            {tab === 'public' && <div className="public-rooms-filters flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="relative block w-full sm:max-w-[260px]">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Buscar salas, vídeos..." aria-label="Buscar salas públicas" className="w-full rounded-2xl border border-white/[0.1] bg-white/[0.035] py-3 pl-11 pr-10 text-sm text-white outline-none transition placeholder:text-white/40 focus:border-fuchsia-400/50 focus:bg-white/[0.06]" />
                {query && <button type="button" aria-label="Limpar busca" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"><X className="h-4 w-4" /></button>}
              </label>
              <div className="flex flex-wrap gap-2" aria-label="Filtrar salas por tipo de vídeo">
                {mediaFilters.map(({ id, label, icon: Icon }) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold transition ${filter === id ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-white shadow-[0_0_22px_rgba(217,70,239,.12)]' : 'border-white/[0.08] bg-white/[0.025] text-white/65 hover:border-white/20 hover:text-white'}`}>
                    <Icon className="h-3.5 w-3.5" />{label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" aria-pressed={onlyPlaying} onClick={() => setOnlyPlaying((value) => !value)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition ${onlyPlaying ? 'border-emerald-300/40 bg-emerald-300/10 text-emerald-100' : 'border-white/[0.08] bg-white/[0.025] text-white/60 hover:border-white/20 hover:text-white'}`}>
                  <Radio className="h-3.5 w-3.5" />Tocando agora
                </button>
                <div className="relative inline-flex w-44 max-w-full items-center rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-xs text-white/60 transition hover:border-fuchsia-300/25 hover:bg-white/[0.045]">
                  <ArrowDownWideNarrow aria-hidden="true" className="pointer-events-none absolute left-3 h-3.5 w-3.5" />
                  <StyledSelect
                    ariaLabel="Ordenar salas públicas"
                    value={order}
                    onChange={(value) => setOrder(value as 'activity' | 'recent')}
                    options={[{ value: 'activity', label: 'Mais ativas' }, { value: 'recent', label: 'Mais recentes' }]}
                    className="w-full"
                    triggerClassName="w-full justify-center pl-5 text-xs text-white/75 hover:text-white"
                    menuPlacement="center"
                    menuClassName="w-44 max-w-[calc(100vw-2rem)]"
                  />
                </div>
              </div>
            </div>}
            </div>
          </div>

          {tab === 'public' ? (
            <>
              {loading ? (
                <div className="flex min-h-48 items-center justify-center gap-3 rounded-3xl border border-white/[0.08] bg-white/[0.025] text-sm text-white/55"><Loader2 className="h-5 w-5 animate-spin text-fuchsia-300" />Buscando salas ao vivo...</div>
              ) : error ? (
                <div className="rounded-3xl border border-rose-300/15 bg-rose-400/[0.06] px-5 py-10 text-center">
                  <p className="text-sm text-rose-100/80">{error}</p>
                  <button type="button" onClick={() => setReloadVersion((version) => version + 1)} className="mt-3 text-sm font-semibold text-fuchsia-200 hover:text-white">Tentar novamente</button>
                </div>
              ) : filteredRooms.length ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {filteredRooms.map((room) => <PublicRoomCard key={room.code} room={room} onJoin={() => navigate(`/room/${encodeURIComponent(room.code)}`)} />)}
                </div>
              ) : (
                <div className="flex min-h-48 flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.12] bg-white/[0.02] px-5 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-fuchsia-300/15 bg-fuchsia-400/[0.08] text-fuchsia-200"><UsersRound className="h-5 w-5" /></span>
                  <h3 className="mt-3 font-semibold text-white">{query || filter !== 'all' || onlyPlaying ? 'Nenhuma sala encontrada' : 'Ainda não há salas públicas ao vivo'}</h3>
                  <p className="mt-1 max-w-md text-sm text-white/50">{query || filter !== 'all' || onlyPlaying ? 'Tente outro termo ou filtro, ou crie uma nova sala para começar.' : 'Quando alguém abrir uma sessão pública, ela aparecerá aqui automaticamente.'}</p>
                  {(query || filter !== 'all' || onlyPlaying) && <button type="button" onClick={() => { setQuery(''); setFilter('all'); setOnlyPlaying(false) }} className="mt-3 text-sm font-semibold text-fuchsia-200 hover:text-white">Limpar filtros</button>}
                  <Link to="/create" className="btn-primary mt-4 !py-2.5">Criar uma sala</Link>
                </div>
              )}
            </>
          ) : (
            <div className="glass-card flex flex-col items-center gap-5 rounded-3xl px-6 py-10 text-center sm:flex-row sm:justify-between sm:px-9 sm:text-left">
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:text-left">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-violet-300/15 bg-violet-400/[0.09] text-violet-200"><LockKeyhole className="h-6 w-6" /></span>
                <div><h3 className="font-display text-xl font-bold">Entre com o convite do anfitrião</h3><p className="mt-1 max-w-xl text-sm leading-6 text-white/55">Salas privadas não aparecem na busca. Use o código compartilhado para entrar com sua conta.</p></div>
              </div>
              <Link to="/join" className="btn-primary shrink-0"><UsersRound className="h-4 w-4" />Entrar com código</Link>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function PublicRoomCard({ room, onJoin }: { room: PublicRoom; onJoin: () => void }) {
  const isYouTube = room.media_provider === 'youtube'
  const isGoogleDrive = room.media_provider === 'google_drive'
  const isVimeo = room.media_provider === 'vimeo'
  const videoTitle = room.media_title?.trim()

  return (
    <article className="group flex min-h-[172px] gap-3 rounded-3xl border border-white/[0.09] bg-[linear-gradient(145deg,rgba(28,14,43,.9),rgba(15,9,28,.92))] p-2.5 shadow-[0_12px_35px_rgba(0,0,0,.16)] transition duration-200 hover:-translate-y-0.5 hover:border-fuchsia-300/25 hover:bg-white/[0.055] sm:gap-4 sm:p-3">
      <div className="relative w-[34%] max-w-[150px] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[radial-gradient(ellipse_at_bottom_left,rgba(236,72,153,.38),transparent_55%),linear-gradient(135deg,#26123d,#0b1028)] sm:w-[38%]">
        {room.thumbnail_url ? <img src={room.thumbnail_url} alt="" loading="lazy" className="h-full min-h-[148px] w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="flex h-full min-h-[148px] items-center justify-center text-white/65">{isYouTube ? <Video className="h-9 w-9" /> : <Film className="h-9 w-9" />}</div>}
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border border-white/15 bg-fuchsia-600/85 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg backdrop-blur"> <span className="h-1.5 w-1.5 rounded-full bg-white" />{room.is_playing ? 'TOCANDO' : 'AO VIVO · PAUSADA'}</span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col py-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="truncate text-[10px] font-semibold uppercase tracking-[.14em] text-fuchsia-200/70">Sala pública</p><h3 className="line-clamp-1 responsive-full-text-clamp mt-1 font-display text-sm font-bold text-white sm:text-base" title={room.name}>{room.name}</h3></div>
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-sky-100/75 sm:text-xs"><UsersRound className="h-3.5 w-3.5" />{room.online_count} online</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span title={isGoogleDrive ? 'Google Drive · MP4' : undefined} className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-300/15 bg-fuchsia-400/[0.1] px-2.5 py-1 text-[10px] text-fuchsia-100/85">
            {isGoogleDrive && <Cloud className="h-3 w-3 shrink-0" />}
            {isYouTube ? 'YouTube' : isVimeo ? 'Vimeo' : isGoogleDrive ? <>Google Drive <span className="text-fuchsia-100/55">· MP4</span></> : videoTitle ? 'MP4' : 'Aguardando vídeo'}
          </span>
          {videoTitle && <span className="truncate responsive-full-text max-w-full rounded-full border border-white/[0.08] bg-white/[0.045] px-2.5 py-1 text-[10px] text-white/65" title={videoTitle}>{videoTitle}</span>}
        </div>
        <p className="truncate responsive-full-text mt-2 text-[11px] text-white/50">Anfitrião <span className="font-medium text-fuchsia-200">{room.host_name}</span></p>
        <button type="button" onClick={onJoin} className="btn-primary mt-auto w-full !gap-2 !py-2 !text-xs sm:!py-2.5 sm:!text-sm"><UsersRound className="h-4 w-4" />Entrar agora</button>
      </div>
    </article>
  )
}
