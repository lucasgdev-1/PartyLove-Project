import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, LogIn, Play, ShieldCheck, Sparkles } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import { login, setAuth } from '../services/api'

export default function LoginScreen() {
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await login(identifier.trim(), password)
      setAuth(data.access_token, data.username)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <style>{`
        @keyframes login-aurora-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) scale(.96); }
          50% { transform: translate3d(4%, -5%, 0) scale(1.08); }
        }
        @keyframes login-star-twinkle {
          0%, 100% { opacity: .25; transform: scale(.7); }
          50% { opacity: .95; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .login-aurora, .login-twinkle { animation: none !important; }
        }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'radial-gradient(ellipse 38% 48% at 14% 34%, rgba(188,55,230,.17), transparent 100%), radial-gradient(ellipse 34% 46% at 88% 69%, rgba(76,91,225,.14), transparent 100%), radial-gradient(ellipse 45% 34% at 62% 8%, rgba(119,38,158,.12), transparent 100%)' }} />
      <div aria-hidden="true" className="login-aurora pointer-events-none absolute -left-[10%] top-[12%] h-[34rem] w-[42rem] max-w-[70vw] rounded-full opacity-80 [background:radial-gradient(ellipse,rgba(219,58,238,.17)_0%,rgba(117,55,203,.1)_38%,transparent_72%)] [animation:login-aurora-drift_24s_ease-in-out_infinite] [will-change:transform]" />
      <div aria-hidden="true" className="login-aurora pointer-events-none absolute -right-[12%] bottom-[3%] h-[38rem] w-[46rem] max-w-[74vw] rounded-full opacity-75 [background:radial-gradient(ellipse,rgba(63,100,238,.17)_0%,rgba(139,55,202,.1)_42%,transparent_73%)] [animation:login-aurora-drift_31s_ease-in-out_infinite_reverse] [will-change:transform]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle, rgba(238,215,255,.8) .8px, transparent 1px), radial-gradient(circle, rgba(184,128,255,.65) 1px, transparent 1.3px)', backgroundSize: '83px 83px, 149px 149px', backgroundPosition: '0 0, 37px 61px' }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="login-twinkle absolute left-[17%] top-[22%] h-1 w-1 rounded-full bg-fuchsia-100 shadow-[0_0_12px_3px_rgba(232,121,249,.55)] [animation:login-star-twinkle_4.8s_ease-in-out_infinite] [will-change:transform,opacity]" />
        <span className="login-twinkle absolute left-[73%] top-[18%] h-1 w-1 rounded-full bg-indigo-100 shadow-[0_0_12px_3px_rgba(129,140,248,.5)] [animation:login-star-twinkle_6.2s_ease-in-out_1.1s_infinite] [will-change:transform,opacity]" />
        <span className="login-twinkle absolute left-[82%] top-[54%] h-[3px] w-[3px] rounded-full bg-fuchsia-100 shadow-[0_0_10px_3px_rgba(232,121,249,.5)] [animation:login-star-twinkle_5.4s_ease-in-out_2s_infinite] [will-change:transform,opacity]" />
      </div>
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
        <div className="grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[0.86fr_1.14fr] lg:gap-8">
          <section className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[28px] border border-fuchsia-200/15 bg-[#160b25] p-7 shadow-[0_24px_80px_rgba(0,0,0,.3)] sm:p-9 lg:min-h-[610px]">
            <img src="/cinema-party-hero-v2.png" alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center] opacity-45" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#13071f]/95 via-[#13071f]/68 to-[#10051c]/55" />
            <div className="relative">
              <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-white/70 backdrop-blur transition hover:border-fuchsia-300/40 hover:text-white">
                <ArrowLeft className="h-4 w-4" /> Voltar ao início
              </Link>
              <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-400/10 px-3.5 py-2 text-xs font-semibold text-fuchsia-100 shadow-[0_0_28px_rgba(217,70,239,.1)]">
                <Sparkles className="h-3.5 w-3.5" /> SUA PRÓXIMA SESSÃO
              </div>
              <h1 className="mt-5 max-w-lg font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
                Que bom ter você <span className="text-gradient">de volta.</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">
                Entre na sua conta e continue de onde a diversão parou. Sua turma e suas salas estão esperando.
              </p>
            </div>
            <div className="relative mt-10 overflow-hidden rounded-2xl border border-white/10 bg-[#1a1028]/75 p-4 shadow-xl backdrop-blur-xl">
              <div aria-hidden="true" className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-fuchsia-500/10" />
              <div className="relative flex items-center gap-3">
                <div className="flex -space-x-2">
                  <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-[#21132f] bg-gradient-to-br from-rose-300 to-purple-600 text-xs font-bold">M</span>
                  <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-[#21132f] bg-gradient-to-br from-blue-300 to-indigo-600 text-xs font-bold">L</span>
                  <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-[#21132f] bg-gradient-to-br from-fuchsia-300 to-pink-600 text-xs font-bold">A</span>
                </div>
                <div className="min-w-0">
                  <p className="font-semibold">A sessão fica melhor junto</p>
                  <p className="mt-0.5 text-xs text-white/45">Filmes, reações e conversa em sincronia</p>
                </div>
                <span className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fuchsia-400/10 text-fuchsia-200"><Play className="h-4 w-4 fill-current" /></span>
              </div>
            </div>
          </section>

          <section className="flex flex-col justify-center rounded-[28px] border border-white/10 bg-[#12091e]/90 p-5 shadow-[0_24px_80px_rgba(0,0,0,.35)] backdrop-blur-xl sm:p-8 lg:p-9">
            <div className="mb-7">
              <p className="text-xs font-semibold uppercase tracking-[.18em] text-fuchsia-300">Acesso LoveParty</p>
              <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Entrar na sua conta</h2>
              <p className="mt-2 text-sm leading-6 text-white/55">Acesse para criar salas, conversar no chat e manter seu histórico.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="login-identifier" className="mb-2 block text-sm font-semibold text-white/80">Usuário ou e-mail</label>
              <input
                id="login-identifier"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                minLength={3}
                maxLength={255}
                placeholder="nome de usuário ou email@exemplo.com"
                autoComplete="username"
                className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-3.5 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="block text-sm font-semibold text-white/80">Senha</label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-fuchsia-300 transition hover:text-fuchsia-200"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                id="login-password"
                required
                minLength={6}
                placeholder="Sua senha"
                autoComplete="current-password"
                className="rounded-2xl bg-[#1a1028] py-3.5 text-sm placeholder:text-white/35"
              />
            </div>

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
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
            </form>

          <div className="mt-6 flex items-center gap-3 text-xs text-white/35"><span className="h-px flex-1 bg-white/10" /><span>ou</span><span className="h-px flex-1 bg-white/10" /></div>
          <p className="mt-5 text-center text-sm text-white/50">
            Ainda não tem conta?{' '}
            <Link to="/register" className="font-semibold text-fuchsia-300 transition hover:text-fuchsia-200">
              Criar conta
            </Link>
          </p>
          <div className="mt-7 flex items-center justify-center gap-2 text-xs text-white/35"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300/70" /> Seus dados ficam protegidos</div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}
