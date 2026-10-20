import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Clapperboard, Loader2, Play, Search, Youtube, Cloud, ShieldCheck } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { createRoom, getGoogleDriveFileMetadata, getGoogleDriveStatus, getUsername, isAuthenticated, searchYouTube, startGoogleDriveConnect, type GoogleDriveStatus, type YouTubeSearchResult } from '../services/api'
import { openGoogleDrivePicker } from '../services/googleDrivePicker'
import { parseVimeoUrl } from '../components/vimeoMedia'

function getYouTubeVideoId(value: string): string | null {
  try {
    const url = new URL(value.trim())
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    let id = ''
    if (host === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0] ?? ''
    else if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v') ?? ''
      else if (/^\/(embed|shorts|live)\//.test(url.pathname)) id = url.pathname.split('/')[2] ?? ''
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}

export default function CreateRoom() {
  const navigate = useNavigate()
  const [authed, setAuthed] = useState(false)
  const [providerSelected, setProviderSelected] = useState(false)
  const [driveSelected, setDriveSelected] = useState(false)
  const [vimeoSelected, setVimeoSelected] = useState(false)
  const [vimeoUrl, setVimeoUrl] = useState('')
  const [vimeoError, setVimeoError] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<YouTubeSearchResult[]>([])
  const [searched, setSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<YouTubeSearchResult | null>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searchError, setSearchError] = useState('')
  const [driveStatus, setDriveStatus] = useState<GoogleDriveStatus | null>(null)
  const [driveBusy, setDriveBusy] = useState(false)
  const [driveError, setDriveError] = useState('')
  const [driveFile, setDriveFile] = useState<{ id: string; name: string; mime_type: string; size_bytes: number } | null>(null)
  const [driveConsent, setDriveConsent] = useState(false)
  const drivePopupRef = useRef<Window | null>(null)
  const driveOAuthOriginRef = useRef<string | null>(null)
  const drivePopupMonitorRef = useRef<number | null>(null)

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true })
      return
    }
    setAuthed(true)
    void getGoogleDriveStatus().then(setDriveStatus).catch(() => setDriveStatus(null))
  }, [navigate])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.source !== drivePopupRef.current
        || event.origin !== driveOAuthOriginRef.current
        || event.data?.type !== 'loveparty-google-drive-oauth'
      ) return
      drivePopupRef.current = null
      driveOAuthOriginRef.current = null
      if (drivePopupMonitorRef.current !== null) {
        window.clearInterval(drivePopupMonitorRef.current)
        drivePopupMonitorRef.current = null
      }
      if (event.data.success) {
        void refreshDriveConnectionAndOpenPicker()
      } else {
        setDriveBusy(false)
        setDriveError('Não foi possível conectar o Google Drive. Tente novamente.')
      }
    }
    window.addEventListener('message', onMessage)
    const callbackResult = new URLSearchParams(window.location.search).get('googleDriveConnected')
    if (callbackResult) {
      if (callbackResult === 'true') void refreshDriveConnectionAndOpenPicker()
      else setDriveError('Não foi possível conectar o Google Drive. Tente novamente.')
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`)
    }
    return () => {
      window.removeEventListener('message', onMessage)
      if (drivePopupMonitorRef.current !== null) window.clearInterval(drivePopupMonitorRef.current)
    }
  }, [])

  async function connectDrive() {
    if (driveBusy) return
    setDriveError('')
    setDriveBusy(true)
    const popup = window.open('about:blank', 'loveparty-google-drive', 'popup,width=560,height=720')
    if (!popup) {
      setDriveError('Permita a janela de login do Google para conectar o Drive. Depois, o seletor abrirá nesta página.')
      setDriveBusy(false)
      return
    }
    drivePopupRef.current = popup
    try {
      const { authorization_url } = await startGoogleDriveConnect(window.location.origin)
      const redirectUri = new URL(authorization_url).searchParams.get('redirect_uri')
      if (!redirectUri) throw new Error('O servidor não informou o retorno seguro do login Google.')
      driveOAuthOriginRef.current = new URL(redirectUri).origin
      popup.location.href = authorization_url
      drivePopupMonitorRef.current = window.setInterval(() => {
        if (!popup.closed) return
        if (drivePopupMonitorRef.current !== null) window.clearInterval(drivePopupMonitorRef.current)
        drivePopupMonitorRef.current = null
        if (drivePopupRef.current === popup) {
          drivePopupRef.current = null
          driveOAuthOriginRef.current = null
          setDriveBusy(false)
        }
      }, 500)
    } catch (err) {
      popup?.close()
      drivePopupRef.current = null
      driveOAuthOriginRef.current = null
      setDriveError(err instanceof Error ? err.message : 'Não foi possível iniciar a conexão com o Google Drive.')
      setDriveBusy(false)
    }
  }

  async function refreshDriveConnectionAndOpenPicker() {
    setDriveBusy(true)
    setDriveError('')
    try {
      const status = await getGoogleDriveStatus()
      setDriveStatus(status)
      if (!status.configured) {
        throw new Error('O Google Drive não está configurado neste ambiente.')
      }
      if (!status.connected) {
        throw new Error('A conta Google não foi conectada. Tente novamente.')
      }
      await selectDriveFile()
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Não foi possível abrir o Google Drive.')
      setDriveBusy(false)
    }
  }

  async function selectDriveFile() {
    setDriveBusy(true)
    setDriveError('')
    try {
      const [id] = await openGoogleDrivePicker()
      if (!id) return
      const metadata = await getGoogleDriveFileMetadata(id)
      setDriveFile({ id, ...metadata })
      setDriveConsent(false)
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Não foi possível selecionar esse vídeo.')
    } finally {
      setDriveBusy(false)
    }
  }

  async function selectDriveProvider() {
    if (driveBusy) return
    const changedProvider = !driveSelected
    setProviderSelected(false)
    setVimeoSelected(false)
    setDriveSelected(true)
    setSelected(null)
    setDriveError('')
    if (changedProvider) {
      setDriveFile(null)
      setDriveConsent(false)
    }

    let status = driveStatus
    if (!status) {
      setDriveBusy(true)
      try {
        status = await getGoogleDriveStatus()
        setDriveStatus(status)
      } catch (err) {
        setDriveError(err instanceof Error ? err.message : 'Não foi possível verificar a conexão com o Google Drive.')
        setDriveBusy(false)
        return
      }
      setDriveBusy(false)
    }
    if (!status.configured) return
    if (status.connected) await selectDriveFile()
    else await connectDrive()
  }

  async function createDriveRoom() {
    if (!driveFile || !driveConsent || loading) return
    setLoading(true)
    setError('')
    try {
      const username = getUsername() || 'Anfitrião'
      const room = await createRoom({
        name: `Sala de ${username}`,
        is_private: false,
        google_drive_file_id: driveFile.id,
        google_drive_consent: true,
      })
      navigate(`/room/${room.code}`)
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Não foi possível criar a sala com este vídeo.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSearch(event: FormEvent) {
    event.preventDefault()
    const term = query.trim()
    if (term.length < 2 || searching) return
    setSearching(true)
    setSearchError('')
    setError('')
    setSelected(null)
    setResults([])
    setSearched(false)
    try {
      setResults(await searchYouTube(term))
      setSearched(true)
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Não foi possível buscar vídeos agora.')
    } finally {
      setSearching(false)
    }
  }

  function selectLink(event: FormEvent) {
    event.preventDefault()
    setError('')
    const id = getYouTubeVideoId(videoUrl)
    if (!id) {
      setError('Cole um link válido de vídeo do YouTube, não de canal ou playlist.')
      return
    }
    setSearchError('')
    setSelected({
      id,
      title: `YouTube · ${id}`,
      channel: 'Vídeo escolhido pelo link',
      thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    })
  }

  async function handleCreate() {
    if (!selected || loading) return
    setError('')
    setLoading(true)
    try {
      const username = getUsername() || 'Anfitrião'
      const room = await createRoom({
        name: `Sala de ${username}`,
        is_private: false,
        video_url: `https://www.youtube.com/watch?v=${selected.id}`,
        video_title: selected.title.slice(0, 200),
      })
      navigate(`/room/${room.code}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a sala')
    } finally {
      setLoading(false)
    }
  }

  async function createVimeoRoom(event: FormEvent) {
    event.preventDefault()
    const video = parseVimeoUrl(vimeoUrl)
    if (!video || loading) {
      setVimeoError('Cole um link válido de vídeo do Vimeo. Lives e links de canal não são aceitos.')
      return
    }
    setVimeoError('')
    setLoading(true)
    try {
      const username = getUsername() || 'Anfitrião'
      const room = await createRoom({ name: `Sala de ${username}`, is_private: false, video_url: video.canonicalUrl, video_title: `Vimeo · ${video.id}` })
      navigate(`/room/${room.code}`)
    } catch (err) {
      setVimeoError(err instanceof Error ? err.message : 'Não foi possível criar a sala com este vídeo.')
    } finally {
      setLoading(false)
    }
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-party-dark">
        <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
      </div>
    )
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <style>{`
        @keyframes create-aurora-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) scale(.96); }
          50% { transform: translate3d(4%, -5%, 0) scale(1.08); }
        }
        @keyframes create-star-twinkle {
          0%, 100% { opacity: .25; transform: scale(.7); }
          50% { opacity: .95; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .create-aurora, .create-twinkle { animation: none !important; }
        }
      `}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(ellipse 38% 48% at 14% 34%, rgba(188, 55, 230, .17), transparent 100%), radial-gradient(ellipse 34% 46% at 88% 69%, rgba(76, 91, 225, .14), transparent 100%), radial-gradient(ellipse 45% 34% at 62% 8%, rgba(119, 38, 158, .12), transparent 100%), linear-gradient(115deg, transparent 22%, rgba(233, 119, 255, .035) 45%, transparent 62%)',
        }}
      />
      <div aria-hidden="true" className="create-aurora pointer-events-none absolute -left-[10%] top-[12%] h-[34rem] w-[42rem] max-w-[70vw] rounded-full opacity-80 [background:radial-gradient(ellipse,rgba(219,58,238,.17)_0%,rgba(117,55,203,.1)_38%,transparent_72%)] [animation:create-aurora-drift_24s_ease-in-out_infinite] [will-change:transform]" />
      <div aria-hidden="true" className="create-aurora pointer-events-none absolute -right-[12%] bottom-[3%] h-[38rem] w-[46rem] max-w-[74vw] rounded-full opacity-75 [background:radial-gradient(ellipse,rgba(63,100,238,.17)_0%,rgba(139,55,202,.1)_42%,transparent_73%)] [animation:create-aurora-drift_31s_ease-in-out_infinite_reverse] [will-change:transform]" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(238, 215, 255, .8) .8px, transparent 1px), radial-gradient(circle, rgba(184, 128, 255, .65) 1px, transparent 1.3px), radial-gradient(circle, rgba(255, 255, 255, .45) .6px, transparent .9px)',
          backgroundSize: '83px 83px, 149px 149px, 211px 211px',
          backgroundPosition: '0 0, 37px 61px, 89px 23px',
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="create-twinkle absolute left-[17%] top-[22%] h-1 w-1 rounded-full bg-fuchsia-100 shadow-[0_0_12px_3px_rgba(232,121,249,.55)] [animation:create-star-twinkle_4.8s_ease-in-out_infinite] [will-change:transform,opacity]" />
        <span className="create-twinkle absolute left-[73%] top-[18%] h-1 w-1 rounded-full bg-indigo-100 shadow-[0_0_12px_3px_rgba(129,140,248,.5)] [animation:create-star-twinkle_6.2s_ease-in-out_1.1s_infinite] [will-change:transform,opacity]" />
        <span className="create-twinkle absolute left-[82%] top-[54%] h-[3px] w-[3px] rounded-full bg-fuchsia-100 shadow-[0_0_10px_3px_rgba(232,121,249,.5)] [animation:create-star-twinkle_5.4s_ease-in-out_2s_infinite] [will-change:transform,opacity]" />
        <span className="create-twinkle absolute left-[28%] top-[79%] h-[3px] w-[3px] rounded-full bg-blue-100 shadow-[0_0_10px_3px_rgba(129,140,248,.48)] [animation:create-star-twinkle_7s_ease-in-out_.6s_infinite] [will-change:transform,opacity]" />
        <span className="create-twinkle absolute left-[61%] top-[88%] h-1 w-1 rounded-full bg-white shadow-[0_0_12px_3px_rgba(255,255,255,.38)] [animation:create-star-twinkle_5.8s_ease-in-out_1.7s_infinite] [will-change:transform,opacity]" />
      </div>
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
        <div className="grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[0.86fr_1.14fr] lg:gap-8">
          <section className="relative flex min-h-[300px] flex-col justify-between overflow-hidden rounded-[28px] border border-fuchsia-200/15 bg-[#160b25] p-7 shadow-[0_24px_80px_rgba(0,0,0,.3)] sm:p-9 lg:min-h-[570px]">
            <img src="/cinema-party-hero-v2.png" alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center] opacity-45" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#13071f]/95 via-[#13071f]/65 to-[#10051c]/55" />
            <div className="relative">
              <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-white/70 backdrop-blur transition hover:border-fuchsia-300/40 hover:text-white">
                <ArrowLeft className="h-4 w-4" /> Voltar ao início
              </Link>
              <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-400/10 px-3.5 py-2 text-xs font-semibold text-fuchsia-100 shadow-[0_0_28px_rgba(217,70,239,.1)]">
                <Play className="h-3.5 w-3.5 fill-current" /> NOVA SESSÃO
              </div>
              <h1 className="mt-5 max-w-lg font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
                Uma noite melhor começa <span className="text-gradient">juntos.</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">
                Escolha o vídeo e prepare a sala. Seus amigos entram para assistir e conversar no mesmo ritmo.
              </p>
            </div>
            <div className="relative mt-10 rounded-2xl border border-white/10 bg-[#1a1028]/75 p-4 shadow-xl backdrop-blur-xl">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-white/40">Anfitrião</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-indigo-500 font-bold shadow-lg shadow-fuchsia-900/30">{(getUsername() || 'A').slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0">
                  <p className="truncate responsive-full-text font-semibold">{getUsername() || 'Anfitrião'}</p>
                  <p className="mt-0.5 text-xs text-white/45">Sua sala será pública</p>
                </div>
                <span className="ml-auto flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Pronto para criar</span>
              </div>
            </div>
          </section>

          <section className="rounded-[28px] border border-white/10 bg-[#12091e]/90 p-5 shadow-[0_24px_80px_rgba(0,0,0,.35)] backdrop-blur-xl sm:p-8 lg:p-9">
            <div className="mb-7 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-fuchsia-300">Configure sua sala</p>
                <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Escolha onde assistir</h2>
                <p className="mt-2 max-w-lg text-sm leading-6 text-white/55">Encontre o vídeo aqui mesmo ou cole um link compatível.</p>
              </div>
              <span className="hidden h-12 w-12 shrink-0 place-items-center rounded-2xl border border-fuchsia-300/15 bg-fuchsia-400/10 text-fuchsia-200 sm:grid"><Play className="h-5 w-5 fill-current" /></span>
            </div>

            <button
              type="button"
              onClick={selectDriveProvider}
              aria-expanded={driveSelected}
              className={`mb-4 flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition duration-200 ${driveSelected ? 'border-sky-300/45 bg-gradient-to-r from-sky-400/[.11] to-fuchsia-400/[.05] shadow-[0_0_24px_rgba(56,189,248,.07)]' : 'border-white/10 bg-white/[.035] hover:border-sky-300/30 hover:bg-white/[.06]'}`}
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-sky-300/15 bg-sky-400/10 text-sky-200"><Cloud className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">Google Drive</span><span className="mt-1 block text-xs leading-5 text-white/50 sm:text-sm">Entre na sua conta e escolha o vídeo. A sala abre enquanto a cópia temporária é preparada.</span></span>
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${driveSelected ? 'border-emerald-300 bg-emerald-300 text-[#13081c]' : 'border-white/20 text-transparent'}`}>{driveSelected && <Check className="h-4 w-4" />}</span>
            </button>

            {driveSelected && (
              <div className="mb-6 space-y-4 rounded-2xl border border-sky-300/15 bg-sky-400/[.035] p-4 sm:p-5">
                {driveBusy && <p role="status" className="flex items-center gap-2 text-sm text-sky-100"><Loader2 className="h-4 w-4 animate-spin" />{driveStatus?.connected ? 'Abrindo seu Drive…' : 'Conectando ao Google…'}</p>}
                {driveStatus === null ? (
                  <p className="text-sm text-white/55">Verificando a conexão com o Google Drive…</p>
                ) : !driveStatus.configured ? (
                  <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.06] p-4 text-sm text-amber-100">
                    <p className="font-semibold">Falta configurar o Google Drive no servidor</p>
                    <p className="mt-1 text-xs leading-5 text-amber-100/70">
                      Preencha no <code className="text-amber-100">backend/.env</code>
                      {driveStatus.missing_configuration.length > 0 && <>: <code className="break-words text-amber-100">{driveStatus.missing_configuration.join(', ')}</code></>}.
                      {' '}Depois, reinicie os containers para liberar o login e a seleção de vídeos.
                    </p>
                  </div>
                ) : driveStatus.connected ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <p className="min-w-0 flex-1 text-sm text-white/65"><span className="font-medium text-emerald-200">Conta conectada</span>{driveStatus.account_email ? ` · ${driveStatus.account_email}` : ''}</p>
                    <button type="button" onClick={selectDriveFile} disabled={driveBusy} className="btn-secondary disabled:opacity-60">{driveBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}{driveFile ? 'Trocar vídeo' : 'Abrir Drive'}</button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <p className="min-w-0 flex-1 text-xs leading-5 text-white/55">Faça login no Google. Assim que a autorização terminar, o seletor do Drive abre aqui automaticamente.</p>
                    {!driveBusy && <button type="button" onClick={connectDrive} className="btn-secondary"><Cloud className="h-4 w-4" />Entrar no Google</button>}
                  </div>
                )}
                {driveFile && <div className="rounded-xl border border-white/10 bg-black/15 p-3 text-sm"><p className="font-semibold text-white">{driveFile.name}</p><p className="mt-1 text-xs text-white/45">{(driveFile.size_bytes / (1024 * 1024)).toFixed(1)} MB · {driveFile.mime_type}</p></div>}
                {driveFile && <label className="flex cursor-pointer gap-3 rounded-xl border border-white/10 bg-black/15 p-3 text-xs leading-5 text-white/65"><input type="checkbox" checked={driveConsent} onChange={(event) => setDriveConsent(event.target.checked)} className="mt-1 accent-fuchsia-500" /><span><ShieldCheck className="mr-1 inline h-4 w-4 text-emerald-200" />Autorizo a cópia temporária deste vídeo para armazenamento privado, para que os participantes desta sala possam reproduzi-lo. Confirmo que tenho autorização para compartilhá-lo. O arquivo será removido após o prazo configurado.</span></label>}
                {driveError && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{driveError}</p>}
                {driveFile && <button type="button" onClick={createDriveRoom} disabled={!driveConsent || loading} className="btn-primary w-full disabled:opacity-50">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{loading ? 'Criando sala...' : 'Criar sala com este vídeo'}</button>}
              </div>
            )}

            <button
              type="button"
              onClick={() => { setVimeoSelected((selected) => !selected); setDriveSelected(false); setProviderSelected(false); setVimeoError('') }}
              aria-expanded={vimeoSelected}
              className={`mb-4 flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition duration-200 ${vimeoSelected ? 'border-sky-300/45 bg-gradient-to-r from-sky-400/[.11] to-fuchsia-400/[.05]' : 'border-white/10 bg-white/[.035] hover:border-sky-300/30 hover:bg-white/[.06]'}`}
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-sky-300/15 bg-sky-400/10 text-sky-200"><Clapperboard className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">Vimeo</span><span className="mt-1 block text-xs leading-5 text-white/50 sm:text-sm">Cole o link de um vídeo público ou não listado.</span></span>
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${vimeoSelected ? 'border-emerald-300 bg-emerald-300 text-[#13081c]' : 'border-white/20 text-transparent'}`}>{vimeoSelected && <Check className="h-4 w-4" />}</span>
            </button>
            {vimeoSelected && <form onSubmit={createVimeoRoom} className="mb-6 space-y-3 rounded-2xl border border-sky-300/15 bg-sky-400/[.035] p-4 sm:p-5">
              <label htmlFor="vimeo-video-url" className="block text-sm font-semibold text-white/80">Link do vídeo do Vimeo</label>
              <input id="vimeo-video-url" type="url" value={vimeoUrl} onChange={(event) => { setVimeoUrl(event.target.value); setVimeoError('') }} required maxLength={500} placeholder="https://vimeo.com/123456789" className="w-full rounded-xl border border-white/10 bg-[#1a1028] px-4 py-3 text-sm text-white placeholder-white/35 outline-none focus:border-sky-300/50" />
              <p className="text-xs leading-5 text-white/50">Somente vídeos que permitem incorporação poderão ser reproduzidos. Links de lives não são aceitos.</p>
              {vimeoError && <p role="alert" className="rounded-lg border border-amber-300/20 bg-amber-300/[.06] px-3 py-2 text-sm text-amber-100">{vimeoError}</p>}
              <button type="submit" disabled={!vimeoUrl.trim() || loading} className="btn-primary w-full disabled:opacity-50">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{loading ? 'Criando sala...' : 'Criar sala com este vídeo'}</button>
            </form>}

          <button
            type="button"
            onClick={() => { setProviderSelected(true); setDriveSelected(false); setVimeoSelected(false) }}
            aria-pressed={providerSelected}
            className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition duration-200 ${
              providerSelected
                ? 'border-red-400/50 bg-gradient-to-r from-red-400/[.12] to-fuchsia-400/[.06] shadow-[0_0_26px_rgba(239,68,68,.08)]'
                : 'border-white/10 bg-white/[0.035] hover:border-red-400/35 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-red-300/15 bg-gradient-to-br from-red-500/20 to-red-900/20 text-red-300">
              <Youtube className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-white">YouTube</span>
              <span className="mt-1 block text-xs leading-5 text-white/50 sm:text-sm">Pesquise um vídeo ou use um link direto.</span>
            </span>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${providerSelected ? 'border-emerald-300 bg-emerald-300 text-[#13081c]' : 'border-white/20 text-transparent'}`}>
              {providerSelected && <Check className="h-4 w-4" />}
            </span>
          </button>

          {providerSelected && (
            <div className="mt-5 space-y-5">
              <form onSubmit={handleSearch} className="rounded-2xl border border-white/[.08] bg-black/15 p-4 sm:p-5">
                <label htmlFor="youtube-search" className="mb-2.5 block text-sm font-semibold text-white/80">Buscar vídeos no YouTube</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="youtube-search"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    disabled={searching}
                    minLength={2}
                    maxLength={100}
                    placeholder="Título, canal ou assunto"
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#1a1028] px-4 py-3 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
                  />
                  <button type="submit" disabled={searching || query.trim().length < 2} className="btn-primary disabled:opacity-60">
                    {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    {searching ? 'Buscando...' : 'Buscar'}
                  </button>
                </div>
                {searchError && <p role="alert" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-sm text-amber-100">{searchError}</p>}
              </form>

              {searched && !selected && (
                <section aria-label="Resultados do YouTube">
                  <h2 className="mb-3 text-sm font-semibold text-white/75">{results.length ? 'Escolha um vídeo' : 'Nenhum vídeo encontrado'}</h2>
                  {results.length ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {results.map((video) => (
                        <button
                          key={video.id}
                          type="button"
                          onClick={() => { setSelected(video); setError('') }}
                          className="group flex overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] text-left transition hover:border-fuchsia-400/50 hover:bg-white/[0.08]"
                        >
                          <img src={video.thumbnail} alt="" loading="lazy" className="h-28 w-36 shrink-0 object-cover sm:w-40" />
                          <span className="min-w-0 p-3">
                            <span className="line-clamp-2 responsive-full-text-clamp block text-sm font-medium text-white group-hover:text-fuchsia-100">{video.title}</span>
                            <span className="truncate responsive-full-text mt-1 block text-xs text-white/45">{video.channel}</span>
                            <span className="mt-2 inline-flex items-center gap-1 text-xs text-fuchsia-300"><Play className="h-3 w-3" /> Selecionar</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : <p className="text-sm text-white/45">Tente outro título, canal ou assunto.</p>}
                </section>
              )}

              {!selected && (
                <details className="rounded-2xl border border-white/[.08] bg-black/10 p-4 sm:p-5">
                  <summary className="cursor-pointer text-sm font-medium text-white/65 marker:text-fuchsia-300 hover:text-white">Já tenho o link de um vídeo</summary>
                  <form onSubmit={selectLink} className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={videoUrl}
                      onChange={(event) => setVideoUrl(event.target.value)}
                      required
                      maxLength={500}
                      placeholder="https://www.youtube.com/watch?v=..."
                      aria-label="Link do vídeo do YouTube"
                      className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#1a1028] px-4 py-3 text-sm text-white placeholder-white/35 outline-none focus:border-fuchsia-400/60"
                    />
                    <button type="submit" className="btn-secondary">Usar vídeo</button>
                  </form>
                </details>
              )}

              {selected && (
                <section className="overflow-hidden rounded-2xl border border-fuchsia-300/30 bg-white/[0.04]">
                  <div className="aspect-video bg-black">
                    <iframe
                      key={selected.id}
                      src={`https://www.youtube-nocookie.com/embed/${selected.id}?rel=0`}
                      title={`Prévia de ${selected.title}`}
                      allow="encrypted-media; picture-in-picture; fullscreen"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      className="h-full w-full"
                    />
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-medium text-fuchsia-300">Vídeo selecionado</p>
                    <h2 className="mt-1 font-semibold text-white">{selected.title}</h2>
                    <p className="mt-1 text-sm text-white/45">{selected.channel}</p>
                    <button type="button" onClick={() => setSelected(null)} className="mt-3 text-sm text-fuchsia-300 underline-offset-2 hover:underline">Escolher outro vídeo</button>
                  </div>
                </section>
              )}

              {selected && (
                <div className="space-y-3">
                  <p className="text-sm text-white/50">
                    A sala será criada como <span className="font-medium text-white">Sala de {getUsername() || 'Anfitrião'}</span>, pública e com o vídeo pausado. Você poderá torná-la privada dentro da sala.
                  </p>
                  {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}
                  <button type="button" onClick={handleCreate} disabled={loading} className="btn-primary w-full disabled:opacity-60">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    {loading ? 'Criando sala...' : 'Criar sala com este vídeo'}
                  </button>
                </div>
              )}
              {!selected && error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}
            </div>
          )}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}
