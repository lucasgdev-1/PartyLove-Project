import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, CheckCircle2, KeyRound, Loader2, LogIn, Mail, ShieldCheck } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import { forgotPassword, resetPassword } from '../services/api'

type Step = 'identifier' | 'reset' | 'done'

export default function ForgotPasswordScreen() {
  const [step, setStep] = useState<Step>('identifier')
  const [identifier, setIdentifier] = useState('')
  const [emailMasked, setEmailMasked] = useState('')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await forgotPassword(identifier.trim())
      setEmailMasked(data.email_masked)
      setStep('reset')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível solicitar o código')
    } finally {
      setLoading(false)
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (code.trim().length !== 6) {
      setError('Informe o código de 6 letras recebido')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('As novas senhas não coincidem')
      return
    }
    if (newPassword.length < 6) {
      setError('A senha deve ter no mínimo 6 caracteres')
      return
    }

    setLoading(true)
    try {
      await resetPassword(code.trim().toUpperCase(), newPassword)
      setStep('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível redefinir a senha')
    } finally {
      setLoading(false)
    }
  }

  const inputClass = 'w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-3.5 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]'
  const stepNumber = step === 'identifier' ? 1 : step === 'reset' ? 2 : 3

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <style>{`
        @keyframes forgot-aurora-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) scale(.96); }
          50% { transform: translate3d(4%, -5%, 0) scale(1.08); }
        }
        @keyframes forgot-star-twinkle {
          0%, 100% { opacity: .25; transform: scale(.7); }
          50% { opacity: .95; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .forgot-aurora, .forgot-twinkle { animation: none !important; }
        }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'radial-gradient(ellipse 38% 48% at 14% 34%, rgba(188,55,230,.17), transparent 100%), radial-gradient(ellipse 34% 46% at 88% 69%, rgba(76,91,225,.14), transparent 100%), radial-gradient(ellipse 45% 34% at 62% 8%, rgba(119,38,158,.12), transparent 100%)' }} />
      <div aria-hidden="true" className="forgot-aurora pointer-events-none absolute -left-[10%] top-[12%] h-[34rem] w-[42rem] max-w-[70vw] rounded-full opacity-80 [background:radial-gradient(ellipse,rgba(219,58,238,.17)_0%,rgba(117,55,203,.1)_38%,transparent_72%)] [animation:forgot-aurora-drift_24s_ease-in-out_infinite] [will-change:transform]" />
      <div aria-hidden="true" className="forgot-aurora pointer-events-none absolute -right-[12%] bottom-[3%] h-[38rem] w-[46rem] max-w-[74vw] rounded-full opacity-75 [background:radial-gradient(ellipse,rgba(63,100,238,.17)_0%,rgba(139,55,202,.1)_42%,transparent_73%)] [animation:forgot-aurora-drift_31s_ease-in-out_infinite_reverse] [will-change:transform]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle, rgba(238,215,255,.8) .8px, transparent 1px), radial-gradient(circle, rgba(184,128,255,.65) 1px, transparent 1.3px)', backgroundSize: '83px 83px, 149px 149px', backgroundPosition: '0 0, 37px 61px' }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="forgot-twinkle absolute left-[17%] top-[22%] h-1 w-1 rounded-full bg-fuchsia-100 shadow-[0_0_12px_3px_rgba(232,121,249,.55)] [animation:forgot-star-twinkle_4.8s_ease-in-out_infinite] [will-change:transform,opacity]" />
        <span className="forgot-twinkle absolute left-[73%] top-[18%] h-1 w-1 rounded-full bg-indigo-100 shadow-[0_0_12px_3px_rgba(129,140,248,.5)] [animation:forgot-star-twinkle_6.2s_ease-in-out_1.1s_infinite] [will-change:transform,opacity]" />
        <span className="forgot-twinkle absolute left-[82%] top-[54%] h-[3px] w-[3px] rounded-full bg-fuchsia-100 shadow-[0_0_10px_3px_rgba(232,121,249,.5)] [animation:forgot-star-twinkle_5.4s_ease-in-out_2s_infinite] [will-change:transform,opacity]" />
      </div>
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:py-10">
        <div className="grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[0.86fr_1.14fr] lg:gap-8">
          <section className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[28px] border border-fuchsia-200/15 bg-[#160b25] p-7 shadow-[0_24px_80px_rgba(0,0,0,.3)] sm:p-9 lg:min-h-[600px]">
            <img src="/cinema-party-hero-v2.png" alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center] opacity-45" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#13071f]/95 via-[#13071f]/68 to-[#10051c]/55" />
            <div className="relative">
              <Link to="/login" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-white/70 backdrop-blur transition hover:border-fuchsia-300/40 hover:text-white">
                <ArrowLeft className="h-4 w-4" /> Voltar para entrar
              </Link>
              <div className="mt-10 inline-flex items-center gap-2 rounded-full border border-rose-300/20 bg-rose-400/10 px-3.5 py-2 text-xs font-semibold text-rose-100 shadow-[0_0_28px_rgba(244,63,94,.1)]">
                <KeyRound className="h-3.5 w-3.5" /> RECUPERAÇÃO DE ACESSO
              </div>
              <h1 className="mt-5 max-w-lg font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
                Esqueceu sua <span className="text-gradient">senha?</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">
                Sem problema. Vamos ajudar você a recuperar o acesso à sua conta e voltar para a sessão.
              </p>
            </div>
            <div className="relative mt-10 rounded-2xl border border-white/10 bg-[#1a1028]/75 p-5 shadow-xl backdrop-blur-xl">
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-white/40">Recuperar é simples</p>
              <div className="mt-4 space-y-4">
                {['Informe seu usuário ou e-mail', 'Confirme o código enviado', 'Escolha uma nova senha'].map((item, index) => (
                  <div key={item} className="flex items-center gap-3">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-xs font-bold ${stepNumber > index + 1 ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' : stepNumber === index + 1 ? 'border-fuchsia-300/40 bg-fuchsia-300/15 text-fuchsia-100' : 'border-white/10 bg-white/[.04] text-white/40'}`}>
                      {stepNumber > index + 1 ? <Check className="h-4 w-4" /> : index + 1}
                    </span>
                    <span className={`text-sm ${stepNumber === index + 1 ? 'font-semibold text-white' : 'text-white/55'}`}>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="flex flex-col justify-center rounded-[28px] border border-white/10 bg-[#12091e]/90 p-5 shadow-[0_24px_80px_rgba(0,0,0,.35)] backdrop-blur-xl sm:p-8 lg:p-9">
            {step === 'identifier' && <>
              <div className="mb-7">
                <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-party-gradient shadow-[0_10px_30px_rgba(217,70,239,.22)]"><Mail className="h-5 w-5 text-white" /></span>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-rose-300">Esqueceu a senha?</p>
                <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Recupere sua conta</h2>
                <p className="mt-2 text-sm leading-6 text-white/55">Digite o usuário ou e-mail cadastrado. Enviaremos um código de 6 letras para o e-mail da conta.</p>
              </div>
              <form onSubmit={handleRequest} className="space-y-5">
                <div>
                  <label htmlFor="forgot-identifier" className="mb-2 block text-sm font-semibold text-white/80">Usuário ou e-mail</label>
                  <input id="forgot-identifier" type="text" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required minLength={3} maxLength={255} placeholder="nome de usuário ou email@exemplo.com" autoComplete="username" className={inputClass} />
                </div>
                {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[.08] px-4 py-3 text-sm text-red-200">{error}</p>}
                <button type="submit" disabled={loading} className="btn-primary min-h-12 w-full rounded-2xl disabled:opacity-60">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}{loading ? 'Enviando...' : 'Enviar código de recuperação'}</button>
              </form>
            </>}

            {step === 'reset' && <>
              <div className="mb-6">
                <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-party-gradient shadow-[0_10px_30px_rgba(217,70,239,.22)]"><KeyRound className="h-5 w-5 text-white" /></span>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-rose-300">Etapa 2 de 3</p>
                <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">Crie uma nova senha</h2>
                <p className="mt-2 text-sm leading-6 text-white/55">Enviamos um código para <span className="font-semibold text-white/85">{emailMasked}</span>. Informe-o abaixo e escolha sua nova senha.</p>
              </div>
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label htmlFor="forgot-code" className="mb-2 block text-sm font-semibold text-white/80">Código de 6 letras</label>
                  <input id="forgot-code" type="text" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required maxLength={6} placeholder="EX.: ABCDEF" autoComplete="one-time-code" className={`${inputClass} text-center font-display text-lg font-bold tracking-[0.3em]`} />
                  <p className="mt-1.5 text-xs text-white/40">No modo de desenvolvimento, o código aparece no terminal do backend.</p>
                </div>
                <div><label htmlFor="forgot-new-password" className="mb-2 block text-sm font-semibold text-white/80">Nova senha</label><PasswordInput id="forgot-new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={6} placeholder="Mínimo de 6 caracteres" autoComplete="new-password" className="rounded-2xl bg-[#1a1028] py-3.5 text-sm placeholder:text-white/35" /></div>
                <div><label htmlFor="forgot-confirm-password" className="mb-2 block text-sm font-semibold text-white/80">Confirmar nova senha</label><PasswordInput id="forgot-confirm-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={6} placeholder="Digite a senha novamente" autoComplete="new-password" className="rounded-2xl bg-[#1a1028] py-3.5 text-sm placeholder:text-white/35" /></div>
                {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[.08] px-4 py-3 text-sm text-red-200">{error}</p>}
                <button type="submit" disabled={loading} className="btn-primary min-h-12 w-full rounded-2xl disabled:opacity-60">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}{loading ? 'Redefinindo...' : 'Salvar nova senha'}</button>
              </form>
            </>}

            {step === 'done' && <div className="py-8 text-center">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-emerald-300/20 bg-emerald-300/10 text-emerald-200 shadow-[0_0_36px_rgba(52,211,153,.12)]"><CheckCircle2 className="h-8 w-8" /></span>
              <p className="mt-6 text-xs font-semibold uppercase tracking-[.18em] text-emerald-300">Tudo certo</p>
              <h2 className="mt-2 font-display text-3xl font-bold">Senha redefinida!</h2>
              <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-white/55">Sua senha foi atualizada. Entre novamente e volte para suas salas.</p>
              <Link to="/login" className="btn-primary mt-8 min-h-12 w-full rounded-2xl"><LogIn className="h-4 w-4" />Entrar na minha conta</Link>
            </div>}

            {step !== 'done' && <>
              <div className="mt-6 flex items-center gap-3 text-xs text-white/35"><span className="h-px flex-1 bg-white/10" /><span>ou</span><span className="h-px flex-1 bg-white/10" /></div>
              <p className="mt-5 text-center text-sm text-white/50">Lembrou sua senha?{' '}<Link to="/login" className="font-semibold text-fuchsia-300 transition hover:text-fuchsia-200">Voltar para entrar</Link></p>
            </>}
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-white/35"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300/70" /> Recuperação segura da sua conta</div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}
