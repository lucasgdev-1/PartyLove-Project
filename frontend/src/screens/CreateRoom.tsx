import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, Globe, Lock } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { createRoom, getUsername, isAuthenticated } from '../services/api'

export default function CreateRoom() {
  const navigate = useNavigate()
  const [authed, setAuthed] = useState(false)
  const [name, setName] = useState('')
  const [isPrivate, setIsPrivate] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Proteção: criar sala exige conta logada
  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true })
      return
    }
    setAuthed(true)
  }, [navigate])

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-party-dark">
        <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
      </div>
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const room = await createRoom({ name: name.trim(), is_private: isPrivate })
      navigate(`/room/${room.code}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a sala')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-party-dark">
      <Navbar />
      <main className="flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>

          <h1 className="font-display text-3xl font-bold">Criar uma sala</h1>
          <p className="mt-2 text-white/60">
            Você está criando como{' '}
            <span className="font-medium text-white">{getUsername() || '—'}</span>. Compartilhe o código com quem quiser assistir junto.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">Nome da sala</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
                placeholder="Ex.: Sessão de sexta à noite"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-white/70">Visibilidade</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setIsPrivate(false)}
                  className={`flex flex-col items-start gap-1 rounded-xl border px-4 py-3 text-left text-sm transition ${
                    !isPrivate
                      ? 'border-fuchsia-400/60 bg-fuchsia-400/10 text-white'
                      : 'border-white/10 bg-white/5 text-white/50 hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Globe className="h-4 w-4" />
                    Pública
                  </span>
                  <span className="text-xs text-white/40">Qualquer pessoa pode entrar e assistir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrivate(true)}
                  className={`flex flex-col items-start gap-1 rounded-xl border px-4 py-3 text-left text-sm transition ${
                    isPrivate
                      ? 'border-fuchsia-400/60 bg-fuchsia-400/10 text-white'
                      : 'border-white/10 bg-white/5 text-white/50 hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Lock className="h-4 w-4" />
                    Privada
                  </span>
                  <span className="text-xs text-white/40">Só entra quem tem conta e o código</span>
                </button>
              </div>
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
                <Globe className="h-4 w-4" />
              )}
              {loading ? 'Criando...' : 'Criar sala'}
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  )
}