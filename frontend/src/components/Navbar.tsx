import { Link, useLocation, useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { Play, LogIn, UserPlus, LogOut, Sparkles, CircleHelp, X, UsersRound, Clapperboard, MessageCircle, ListVideo, ShieldCheck } from 'lucide-react'
import { avatarChangeEventName, getAvatarData, isAuthenticated, getUsername, logout } from '../services/api'

export default function Navbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const isRoomPage = location.pathname.startsWith('/room/')
  const [guide, setGuide] = useState<'how' | 'features' | null>(null)
  const authed = isAuthenticated()
  const username = getUsername()
  const [avatarData, setAvatarData] = useState(() => getAvatarData(username))

  useEffect(() => {
    setAvatarData(getAvatarData(username))
    function onAvatarChange(event: Event) {
      const detail = (event as CustomEvent<{ username: string; avatarData: string }>).detail
      if (detail) setAvatarData(detail.avatarData)
    }
    window.addEventListener(avatarChangeEventName, onAvatarChange)
    return () => window.removeEventListener(avatarChangeEventName, onAvatarChange)
  }, [username])

  function handleLogout() {
    logout()
    navigate('/')
  }

  useEffect(() => {
    function openGuide(event: Event) {
      const type = (event as CustomEvent<'how' | 'features'>).detail
      if (type === 'how' || type === 'features') setGuide(type)
    }
    window.addEventListener('loveparty:open-guide', openGuide)
    return () => window.removeEventListener('loveparty:open-guide', openGuide)
  }, [])

  useEffect(() => {
    if (!guide) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setGuide(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [guide])

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#0b0414]/90 shadow-[0_8px_30px_rgba(4,1,12,0.18)] backdrop-blur-xl">
      <div className={`container-party grid grid-cols-[1fr_auto] items-center gap-3 md:grid-cols-[1fr_auto_1fr] ${location.pathname === '/' ? 'landing-navbar-inner' : 'h-[68px]'}`}>
        <Link to="/" className="flex w-fit items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-party-gradient shadow-[0_0_18px_rgba(217,70,239,0.24)]">
            <Play className="h-4 w-4 text-white" fill="currentColor" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight sm:text-xl">
            Love<span className="text-gradient">Party</span>
          </span>
        </Link>

        <nav aria-label="Navegação principal" className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.035] p-1 text-sm text-white/70 shadow-inner shadow-white/[0.02] md:flex">
          {isRoomPage ? (
            <>
              <button type="button" onClick={() => setGuide('how')} className="inline-flex items-center gap-2 rounded-full px-4 py-2 transition hover:bg-white/[0.07] hover:text-white"><CircleHelp className="h-4 w-4 text-fuchsia-300" />Como funciona</button>
              <button type="button" onClick={() => setGuide('features')} className="inline-flex items-center gap-2 rounded-full px-4 py-2 transition hover:bg-white/[0.07] hover:text-white"><Sparkles className="h-4 w-4 text-violet-300" />Recursos</button>
            </>
          ) : (
            <>
              <a href={location.pathname === '/' ? '#como-funciona' : '/#como-funciona'} className="nav-link inline-flex items-center gap-2 rounded-full px-4 py-2"><CircleHelp className="h-4 w-4 text-fuchsia-300" />Como funciona</a>
              <a href={location.pathname === '/' ? '#recursos' : '/#recursos'} className="nav-link inline-flex items-center gap-2 rounded-full px-4 py-2"><Sparkles className="h-4 w-4 text-violet-300" />Recursos</a>
            </>
          )}
        </nav>

        <div className="flex items-center justify-self-end rounded-full border border-white/[0.07] bg-white/[0.025] p-1 sm:gap-1">
          {authed ? (
            <>
              <Link to="/profile" className="hidden items-center gap-2 rounded-full px-2 py-1 transition hover:bg-white/[0.06] sm:flex" title="Editar perfil">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-party-gradient text-sm font-bold text-white shadow-[0_0_14px_rgba(217,70,239,0.2)]">
                  {avatarData ? <img src={avatarData} alt="" className="h-full w-full rounded-full object-cover" /> : username.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[120px] truncate text-sm text-white/70">{username}</span>
              </Link>
              <button onClick={handleLogout} className="btn-ghost inline-flex" title="Sair">
                <LogOut className="h-4 w-4 text-fuchsia-300" />
                <span className="btn-ghost-text">Sair</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" aria-label="Entrar" title="Entrar" className="btn-ghost inline-flex !p-2 sm:!px-4">
                <LogIn className="h-4 w-4 text-fuchsia-300" />
                <span className="btn-ghost-text sr-only sm:not-sr-only">Entrar</span>
              </Link>
              <Link to="/register" aria-label="Criar conta" title="Criar conta" className="btn-ghost inline-flex !p-2 sm:!px-4">
                <UserPlus className="h-4 w-4 text-fuchsia-300" />
                <span className="btn-ghost-text sr-only sm:not-sr-only">Criar conta</span>
              </Link>
            </>
          )}
          <Link to="/create" className="btn-primary !rounded-full !px-3 !py-2 sm:!px-4">
            Criar sala
          </Link>
        </div>
      </div>
      {guide && isRoomPage && createPortal((
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#08030f]/70 p-4 backdrop-blur-md" onMouseDown={(event) => { if (event.target === event.currentTarget) setGuide(null) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="guide-title" className="relative max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl border border-white/15 bg-[#160d23]/90 p-6 shadow-[0_24px_100px_rgba(0,0,0,.65)] backdrop-blur-2xl sm:p-8">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(217,70,239,.16),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(99,102,241,.12),transparent_50%)]" />
            <button type="button" onClick={() => setGuide(null)} aria-label="Fechar" className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/65 transition hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
            <div className="relative">
              <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-fuchsia-300/20 bg-fuchsia-300/10 text-fuchsia-200">{guide === 'how' ? <CircleHelp className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}</span>
              <h2 id="guide-title" className="font-display text-2xl font-bold">{guide === 'how' ? 'Como funciona' : 'Recursos da sala'}</h2>
              <p className="mt-2 max-w-lg text-sm leading-6 text-white/65">{guide === 'how' ? 'Crie uma sala, escolha um vídeo do YouTube e convide outras pessoas. A reprodução é sincronizada para todos, enquanto vocês conversam e reagem juntos.' : 'Tudo para curtir uma sessão em grupo: vídeo sincronizado, conversa ao vivo, fila colaborativa e ferramentas para o anfitrião cuidar da sala.'}</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {(guide === 'how' ? [
                  [Clapperboard, '1. Crie sua sala', 'Escolha o vídeo e defina a visibilidade da sala.'],
                  [UsersRound, '2. Convide a galera', 'Compartilhe o código ou link para seus convidados.'],
                  [Play, '3. Assistam juntos', 'O anfitrião controla a reprodução sincronizada.'],
                  [MessageCircle, '4. Conversem', 'Mandem mensagens e reações durante o vídeo.'],
                ] : [
                  [Play, 'Player sincronizado', 'Todos acompanham o mesmo ponto da reprodução.'],
                  [MessageCircle, 'Chat ao vivo', 'Conversem e mencionem participantes na sala.'],
                  [ListVideo, 'Fila da sessão', 'Organizem os próximos vídeos para assistir.'],
                  [ShieldCheck, 'Controles do anfitrião', 'Gerencie participantes e privacidade da sala.'],
                ]).map(([Icon, title, description]) => {
                  const ItemIcon = Icon as typeof Play
                  return <div key={title as string} className="rounded-2xl border border-white/[0.09] bg-white/[0.04] p-4"><ItemIcon className="mb-2 h-4 w-4 text-fuchsia-200" /><h3 className="text-sm font-semibold text-white">{title as string}</h3><p className="mt-1 text-xs leading-5 text-white/55">{description as string}</p></div>
                })}
              </div>
              <button type="button" onClick={() => setGuide(null)} className="btn-primary mt-6 w-full !py-2.5">Entendi</button>
            </div>
          </section>
        </div>
      ), document.body)}
    </header>
  )
}
