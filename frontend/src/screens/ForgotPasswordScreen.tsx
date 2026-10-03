import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Loader2,
  KeyRound,
  CheckCircle2,
  LogIn,
  Mail,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import ParticlesBackground from '../components/ParticlesBackground'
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

  const inputClass =
    'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]'

  return (
    <div className="relative flex min-h-screen flex-col bg-party-dark">
      <ParticlesBackground />
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md">
          <Link
            to="/login"
            className="mb-6 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para entrar
          </Link>

          {step === 'identifier' && (
            <>
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-party-gradient">
                <KeyRound className="h-6 w-6 text-white" />
              </span>
              <h1 className="font-display mt-5 text-3xl font-bold">Esqueci minha senha</h1>
              <p className="mt-2 text-white/60">
                Digite seu <span className="text-white/80">nome de usuário</span> ou{' '}
                <span className="text-white/80">e-mail</span> cadastrado. Enviaremos um{' '}
                <span className="text-white/80">código de 6 letras</span> para o e-mail da
                conta.
              </p>

              <form onSubmit={handleRequest} className="mt-8 space-y-5">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">
                    Usuário ou e-mail
                  </label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    minLength={3}
                    maxLength={255}
                    placeholder="nome de usuário ou email@exemplo.com"
                    className={inputClass}
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={loading} className="btn-primary w-full disabled:opacity-60">
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Mail className="h-4 w-4" />
                  )}
                  {loading ? 'Enviando...' : 'Enviar código'}
                </button>
              </form>
            </>
          )}

          {step === 'reset' && (
            <>
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-party-gradient">
                <KeyRound className="h-6 w-6 text-white" />
              </span>
              <h1 className="font-display mt-5 text-3xl font-bold">Redefinir senha</h1>
              <p className="mt-2 text-white/60">
                Enviamos um código para{' '}
                <span className="font-medium text-white">{emailMasked}</span>. Digite o
                código e defina sua nova senha.
              </p>

              <form onSubmit={handleReset} className="mt-8 space-y-5">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">
                    Código de 6 letras
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    required
                    maxLength={6}
                    placeholder="Ex.: ABCDEF"
                    className={`${inputClass} text-center font-display text-lg font-bold tracking-[0.3em]`}
                  />
                  <p className="mt-1.5 text-xs text-white/35">
                    O código aparece no terminal do backend (modo dev).
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">Nova senha</label>
                  <PasswordInput
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Mínimo de 6 caracteres"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">Confirmar nova senha</label>
                  <PasswordInput
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Repita a nova senha"
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={loading} className="btn-primary w-full disabled:opacity-60">
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                  {loading ? 'Redefinindo...' : 'Redefinir senha'}
                </button>
              </form>
            </>
          )}

          {step === 'done' && (
            <div className="text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h1 className="font-display mt-5 text-3xl font-bold">Senha redefinida!</h1>
              <p className="mt-2 text-white/60">
                Sua senha foi atualizada com sucesso. Agora é só entrar com a nova senha.
              </p>
              <Link to="/login" className="btn-primary mt-8 w-full">
                <LogIn className="h-4 w-4" />
                Entrar na minha conta
              </Link>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  )
}