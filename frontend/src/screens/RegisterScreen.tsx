import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Clapperboard, Loader2, ShieldCheck, Sparkles, UserPlus, UsersRound } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import { register, setAuth } from '../services/api'

export default function RegisterScreen() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password !== confirm) {
      setError('As senhas não coincidem')
      return
    }

    setLoading(true)
    try {
      const data = await register(username.trim(), email.trim(), password)
      setAuth(data.access_token, data.username)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a conta')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <style>{`
        @keyframes register-aurora-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) scale(.96); }
          50% { transform: translate3d(4%, -5%, 0) scale(1.08); }
        }
        @keyframes register-star-twinkle {
          0%, 100% { opacity: .25; transform: scale(.7); }
          50% { opacity: .95; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .register-aurora, .register-twinkle { animation: none !important; }
        }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'radial-gradient(ellipse 38% 48% at 14% 34%, rgba(188,55,230,.17), transparent 100%), radial-gradient(ellipse 34% 46% at 88% 69%, rgba(76,91,225,.14), transparent 100%), radial-gradient(ellipse 45% 34% at 62% 8%, rgba(119,38,158,.12), transparent 100%)' }} />
      <div aria-hidden="true" className="register-aurora pointer-events-none absolute -left-[10%] top-[12%] h-[34rem] w-[42rem] max-w-[70vw] rounded-full opacity-80 [background:radial-gradient(ellipse,rgba(219,58,238,.17)_0%,rgba(117,55,203,.1)_38%,transparent_72%)] [animation:register-aurora-drift_24s_ease-in-out_infinite] [will-change:transform]" />
      <div aria-hidden="true" className="register-aurora pointer-events-none absolute -right-[12%] bottom-[3%] h-[38rem] w-[46rem] max-w-[74vw] rounded-full opacity-75 [background:radial-gradient(ellipse,rgba(63,100,238,.17)_0%,rgba(139,55,202,.1)_42%,transparent_73%)] [animation:register-aurora-drift_31s_ease-in-out_infinite_reverse] [will-change:transform]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle, rgba(238,215,255,.8) .8px, transparent 1px), radial-gradient(circle, rgba(184,128,255,.65) 1px, transparent 1.3px)', backgroundSize: '83px 83px, 149px 149px', backgroundPosition: '0 0, 37px 61px' }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="register-twinkle absolute left-[17%] top-[22%] h-1 w-1 rounded-full bg-fuchsia-100 shadow-[0_0_12px_3px_rgba(232,121,249,.55)] [animation:register-star-twinkle_4.8s_ease-in-out_infinite] [will-change:transform,opacity]" />
        <span className="register-twinkle absolute left-[73%] top-[18%] h-1 w-1 rounded-full bg-indigo-100 shadow-[0_0_12px_3px_rgba(129,140,248,.5)] [animation:register-star-twinkle_6.2s_ease-in-out_1.1s_infinite] [will-change:transform,opacity]" />
        <span className="register-twinkle absolute left-[82%] top-[54%] h-[3px] w-[3px] rounded-full bg-fuchsia-100 shadow-[0_0_10px_3px_rgba(232,121,249,.5)] [animation:register-star-twinkle_5.4s_ease-in-out_2s_infinite] [will-change:transform,opacity]" />
      </div>
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-4 sm:px-6 lg:py-5">
        <div className="grid w-full max-w-6xl items-stretch gap-5 lg:grid-cols-[0.86fr_1.14fr] lg:gap-6">
          <section className="relative flex min-h-[320px] flex-col justify-between overflow-hidden rounded-[28px] border border-fuchsia-200/15 bg-[#160b25] p-6 shadow-[0_24px_80px_rgba(0,0,0,.3)] sm:p-8 lg:min-h-[520px]">
            <img src="/cinema-party-hero-v2.png" alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center] opacity-45" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#13071f]/95 via-[#13071f]/68 to-[#10051c]/55" />
            <div className="relative">
              <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-white/70 backdrop-blur transition hover:border-fuchsia-300/40 hover:text-white">
                <ArrowLeft className="h-4 w-4" /> Voltar ao início
              </Link>
              <div className="mt-7 inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-400/10 px-3.5 py-2 text-xs font-semibold text-fuchsia-100 shadow-[0_0_28px_rgba(217,70,239,.1)]">
                <Sparkles className="h-3.5 w-3.5" /> SUA PRÓXIMA SESSÃO
              </div>
              <h1 className="mt-4 max-w-lg font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
                A diversão fica melhor <span className="text-gradient">quando é junto.</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">
                Crie sua conta e reúna sua turma para assistir, conversar e reagir em tempo real.
              </p>
            </div>
            <div className="relative mt-7 space-y-2.5">
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#1a1028]/75 p-3 shadow-xl backdrop-blur-xl">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-fuchsia-300/15 bg-fuchsia-400/10 text-fuchsia-200"><Clapperboard className="h-5 w-5" /></span>
                <div><p className="font-semibold">Salas para curtir em grupo</p><p className="mt-0.5 text-xs text-white/45">Um play, todo mundo junto</p></div>
                <Check className="ml-auto h-4 w-4 text-emerald-300" />
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#1a1028]/75 p-3 shadow-xl backdrop-blur-xl">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-violet-300/15 bg-violet-400/10 text-violet-200"><UsersRound className="h-5 w-5" /></span>
                <div><p className="font-semibold">Sua galera sempre por perto</p><p className="mt-0.5 text-xs text-white/45">Chat, reações e fila compartilhada</p></div>
                <span className="ml-auto flex -space-x-2"><i className="h-7 w-7 rounded-full border-2 border-[#21132f] bg-gradient-to-br from-rose-300 to-purple-600" /><i className="h-7 w-7 rounded-full border-2 border-[#21132f] bg-gradient-to-br from-blue-300 to-indigo-600" /><i className="h-7 w-7 rounded-full border-2 border-[#21132f] bg-gradient-to-br from-fuchsia-300 to-pink-600" /></span>
              </div>
            </div>
          </section>

          <section className="flex flex-col justify-center rounded-[28px] border border-white/10 bg-[#12091e]/90 p-4 shadow-[0_24px_80px_rgba(0,0,0,.35)] backdrop-blur-xl sm:p-6 lg:p-7">
            <div className="mb-4">
              <p className="text-xs font-semibold uppercase tracking-[.18em] text-fuchsia-300">Comece por aqui</p>
              <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Crie sua conta</h2>
              <p className="mt-2 text-sm leading-6 text-white/55">Leva só um instante para preparar sua próxima sessão.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label htmlFor="register-username" className="mb-1.5 block text-sm font-semibold text-white/80">Usuário</label>
                <input id="register-username" type="text" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={50} placeholder="Escolha um nome de usuário" autoComplete="username" className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-2.5 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]" />
              </div>

              <div>
                <label htmlFor="register-email" className="mb-1.5 block text-sm font-semibold text-white/80">E-mail</label>
                <input id="register-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={255} placeholder="voce@email.com" autoComplete="email" className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-2.5 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]" />
                <p className="mt-1 text-[11px] text-white/40">Você também pode entrar usando seu nome de usuário.</p>
              </div>

              <div>
                <label htmlFor="register-password" className="mb-1.5 block text-sm font-semibold text-white/80">Senha</label>
                <PasswordInput id="register-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} placeholder="Mínimo de 6 caracteres" autoComplete="new-password" className="rounded-2xl bg-[#1a1028] py-2.5 text-sm placeholder:text-white/35" />
              </div>

              <div>
                <label htmlFor="register-confirm" className="mb-1.5 block text-sm font-semibold text-white/80">Confirmar senha</label>
                <PasswordInput id="register-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={6} placeholder="Digite a senha novamente" autoComplete="new-password" className="rounded-2xl bg-[#1a1028] py-2.5 text-sm placeholder:text-white/35" />
              </div>

              {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[.08] px-4 py-3 text-sm text-red-200">{error}</p>}

              <button type="submit" disabled={loading} className="btn-primary min-h-11 w-full rounded-2xl disabled:opacity-60">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                {loading ? 'Criando...' : 'Criar minha conta'}
              </button>
            </form>

            <div className="mt-4 flex items-center gap-3 text-xs text-white/35"><span className="h-px flex-1 bg-white/10" /><span>ou</span><span className="h-px flex-1 bg-white/10" /></div>
            <p className="mt-3 text-center text-sm text-white/50">Já tem conta?{' '}<Link to="/login" className="font-semibold text-fuchsia-300 transition hover:text-fuchsia-200">Entrar</Link></p>
            <div className="mt-4 flex items-center justify-center gap-2 text-xs text-white/35"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300/70" /> Seus dados ficam protegidos</div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}
