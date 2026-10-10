import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye, Info, Loader2, LogIn, Play, ShieldCheck, Sparkles, UsersRound } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { getUsername, guestRoomTokenKey, isAuthenticated, joinRoom } from '../services/api'

const USERNAME_KEY = 'loveparty_username'

// Nome de convidado SEMPRE único (o backend deduplica por nome).
function makeGuestName(typed: string): string {
  const base = typed.trim() || 'Convidado'
  const suffix = Math.floor(1000 + Math.random() * 9000)
  return `${base} ${suffix}`
}

export default function JoinRoom() {
  const navigate = useNavigate()
  const authed = isAuthenticated()
  const accountName = getUsername()

  const [code, setCode] = useState('')
  const [guestName, setGuestName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const displayName = authed ? accountName : makeGuestName(guestName)
      const room = await joinRoom(code, displayName)
      if (!room || !room.code) {
        throw new Error('A sala voltou sem código — tente novamente')
      }
      // Autenticado → localStorage (conta global).
      // Convidado → sessionStorage (POR ABA): cada guia anônima mantém o SEU
      // nome, sem que uma sobrescreva a outra no mesmo navegador.
      if (authed) {
        sessionStorage.removeItem(guestRoomTokenKey(room.code))
        localStorage.setItem(USERNAME_KEY, displayName)
      } else {
        if (!room.guest_token) {
          throw new Error('Não foi possível validar sua sessão de convidado. Tente novamente.')
        }
        sessionStorage.setItem(USERNAME_KEY, displayName)
        sessionStorage.setItem(guestRoomTokenKey(room.code), room.guest_token)
      }
      navigate(`/room/${room.code}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar na sala')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <style>{`
        @keyframes join-aurora-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) scale(.96); }
          50% { transform: translate3d(4%, -5%, 0) scale(1.08); }
        }
        @keyframes join-star-twinkle {
          0%, 100% { opacity: .25; transform: scale(.7); }
          50% { opacity: .95; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .join-aurora, .join-twinkle { animation: none !important; }
        }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'radial-gradient(ellipse 38% 48% at 14% 34%, rgba(188,55,230,.17), transparent 100%), radial-gradient(ellipse 34% 46% at 88% 69%, rgba(76,91,225,.14), transparent 100%), radial-gradient(ellipse 45% 34% at 62% 8%, rgba(119,38,158,.12), transparent 100%)' }} />
      <div aria-hidden="true" className="join-aurora pointer-events-none absolute -left-[10%] top-[12%] h-[34rem] w-[42rem] max-w-[70vw] rounded-full opacity-80 [background:radial-gradient(ellipse,rgba(219,58,238,.17)_0%,rgba(117,55,203,.1)_38%,transparent_72%)] [animation:join-aurora-drift_24s_ease-in-out_infinite] [will-change:transform]" />
      <div aria-hidden="true" className="join-aurora pointer-events-none absolute -right-[12%] bottom-[3%] h-[38rem] w-[46rem] max-w-[74vw] rounded-full opacity-75 [background:radial-gradient(ellipse,rgba(63,100,238,.17)_0%,rgba(139,55,202,.1)_42%,transparent_73%)] [animation:join-aurora-drift_31s_ease-in-out_infinite_reverse] [will-change:transform]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle, rgba(238,215,255,.8) .8px, transparent 1px), radial-gradient(circle, rgba(184,128,255,.65) 1px, transparent 1.3px)', backgroundSize: '83px 83px, 149px 149px', backgroundPosition: '0 0, 37px 61px' }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="join-twinkle absolute left-[17%] top-[22%] h-1 w-1 rounded-full bg-fuchsia-100 shadow-[0_0_12px_3px_rgba(232,121,249,.55)] [animation:join-star-twinkle_4.8s_ease-in-out_infinite] [will-change:transform,opacity]" />
        <span className="join-twinkle absolute left-[73%] top-[18%] h-1 w-1 rounded-full bg-indigo-100 shadow-[0_0_12px_3px_rgba(129,140,248,.5)] [animation:join-star-twinkle_6.2s_ease-in-out_1.1s_infinite] [will-change:transform,opacity]" />
        <span className="join-twinkle absolute left-[82%] top-[54%] h-[3px] w-[3px] rounded-full bg-fuchsia-100 shadow-[0_0_10px_3px_rgba(232,121,249,.5)] [animation:join-star-twinkle_5.4s_ease-in-out_2s_infinite] [will-change:transform,opacity]" />
      </div>
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
        <div className="grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[0.86fr_1.14fr] lg:gap-8">
          <section className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[28px] border border-fuchsia-200/15 bg-[#160b25] p-7 shadow-[0_24px_80px_rgba(0,0,0,.3)] sm:p-9 lg:min-h-[650px]">
            <img src="/cinema-party-hero-v2.png" alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center] opacity-45" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#13071f]/95 via-[#13071f]/68 to-[#10051c]/55" />
            <div className="relative">
              <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-white/70 backdrop-blur transition hover:border-fuchsia-300/40 hover:text-white">
                <ArrowLeft className="h-4 w-4" /> Voltar ao início
              </Link>
              <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-400/10 px-3.5 py-2 text-xs font-semibold text-fuchsia-100 shadow-[0_0_28px_rgba(217,70,239,.1)]">
                <Sparkles className="h-3.5 w-3.5" /> SESSÃO EM GRUPO
              </div>
              <h1 className="mt-5 max-w-lg font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
                A diversão é melhor <span className="text-gradient">quando é junto.</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">
                Use o código que seu anfitrião compartilhou e chegue bem na hora. O filme já está esperando.
              </p>
            </div>
            <div className="relative mt-10 space-y-3 rounded-2xl border border-white/10 bg-[#1a1028]/75 p-4 shadow-xl backdrop-blur-xl">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-white/40">Como entrar</p>
              <div className="flex items-center gap-3 text-sm text-white/75"><span className="grid h-8 w-8 place-items-center rounded-xl bg-fuchsia-400/10 text-fuchsia-200"><span className="text-xs font-bold">01</span></span>Digite o código da sala</div>
              <div className="flex items-center gap-3 text-sm text-white/75"><span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-400/10 text-indigo-200"><span className="text-xs font-bold">02</span></span>Entre e assista em sincronia</div>
            </div>
          </section>

          <section className="rounded-[28px] border border-white/10 bg-[#12091e]/90 p-5 shadow-[0_24px_80px_rgba(0,0,0,.35)] backdrop-blur-xl sm:p-8 lg:p-9">
            <div className="mb-7">
              <p className="text-xs font-semibold uppercase tracking-[.18em] text-fuchsia-300">Acesso à sessão</p>
              <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Entrar numa sala</h2>
              <p className="mt-2 text-sm leading-6 text-white/55">Digite o código de convite para assistir junto.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="room-code" className="mb-2 block text-sm font-semibold text-white/80">Código da sala</label>
              <input
                id="room-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
                maxLength={8}
                placeholder="Ex.: ABC123"
                autoComplete="off"
                className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-4 text-center font-mono text-xl font-bold tracking-[.28em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07] sm:text-2xl"
              />
              <p className="mt-2 flex items-center gap-1.5 text-xs text-white/40"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300/70" /> O código foi compartilhado pelo anfitrião da sala.</p>
            </div>

            {authed ? (
              <div>
                <label className="mb-2 block text-sm font-semibold text-white/80">Entrando como</label>
                <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.035] px-4 py-3 text-white">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-party-gradient text-sm font-bold shadow-lg shadow-fuchsia-900/20">
                    {accountName.charAt(0).toUpperCase()}
                  </span>
                  <span><span className="block text-sm font-semibold">{accountName}</span><span className="mt-0.5 block text-xs text-white/45">Sua conta LoveParty</span></span>
                  <ShieldCheck className="ml-auto h-5 w-5 text-emerald-300" />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="guest-name" className="mb-2 block text-sm font-semibold text-white/80">Como quer aparecer?</label>
                  <input
                    id="guest-name"
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    maxLength={40}
                    placeholder="Como você quer aparecer? (opcional)"
                    className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-3.5 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
                  />
                  <p className="mt-2 text-xs leading-5 text-white/40">
                    Opcional. Se deixar em branco, você entra como <span className="text-white/65">Convidado</span>. Um número identifica você na sala.
                  </p>
                </div>

                <div className="rounded-2xl border border-sky-300/15 bg-gradient-to-br from-sky-400/[.08] to-indigo-400/[.035] p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-300/10 bg-sky-400/10 text-sky-200">
                      <Info className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-sky-100">Você está entrando como convidado</p>
                      <ul className="mt-3 space-y-2 text-xs leading-5 text-white/60">
                        <li className="flex items-start gap-2">
                          <Eye className="mt-1 h-3.5 w-3.5 shrink-0 text-sky-200/80" />
                          <span>Você <span className="text-white/80">assiste</span> ao que está passando, mas <span className="text-white/80">não pode dar play ou pause</span> no vídeo.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <Play className="mt-1 h-3.5 w-3.5 shrink-0 text-sky-200/80" />
                          <span>Se alguém pausar, você sente a pausa; se derem play, volta a tocar — mas você <span className="text-white/80">não controla</span>.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <UsersRound className="mt-1 h-3.5 w-3.5 shrink-0 text-sky-200/80" />
                          <span>Você <span className="text-white/80">não tem acesso ao chat</span> da sala.</span>
                        </li>
                      </ul>
                      <p className="mt-3 text-xs text-white/40">
                        <Link to="/register" className="font-medium text-sky-300 transition hover:text-sky-200">
                          Crie uma conta
                        </Link>{' '}
                        para conversar e controlar a reprodução.
                      </p>
                    </div>
                  </div>
                </div>
              </>
            )}

            {error && (
              <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[.08] px-4 py-3 text-sm text-red-200">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading} className="btn-primary min-h-12 w-full rounded-2xl disabled:opacity-60">
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              {loading ? 'Entrando...' : authed ? 'Entrar na sala' : 'Entrar como convidado'}
            </button>
            </form>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}
