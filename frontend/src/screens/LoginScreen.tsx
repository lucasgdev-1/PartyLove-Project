import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, LogIn } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import ParticlesBackground from '../components/ParticlesBackground'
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
    <div className="relative flex min-h-screen flex-col bg-party-dark">
      <ParticlesBackground />
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>

          <h1 className="font-display text-3xl font-bold">Entrar na sua conta</h1>
          <p className="mt-2 text-white/60">
            Acesse para criar salas, conversar no chat e manter seu histórico.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">Usuário ou e-mail</label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                minLength={3}
                maxLength={255}
                placeholder="nome de usuário ou email@exemplo.com"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="block text-sm font-medium text-white/70">Senha</label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-fuchsia-300 transition hover:text-fuchsia-200"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Sua senha"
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
                <LogIn className="h-4 w-4" />
              )}
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-white/50">
            Ainda não tem conta?{' '}
            <Link to="/register" className="font-medium text-fuchsia-300 transition hover:text-fuchsia-200">
              Criar conta
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}