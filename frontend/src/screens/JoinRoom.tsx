import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, LogIn } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { joinRoom } from '../services/api'

const USERNAME_KEY = 'loveparty_username'

export default function JoinRoom() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [guestName, setGuestName] = useState(
    () => localStorage.getItem(USERNAME_KEY) ?? '',
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const normalized = code.trim().toUpperCase()
    const name = guestName.trim()

    try {
      await joinRoom(normalized, name)
      localStorage.setItem(USERNAME_KEY, name)
      navigate(`/room/${normalized}`)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível entrar na sala',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-party-dark">
      <Navbar />
      <main className="flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md">
          <Link
            to="/"
            className="mb-6 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>

          <h1 className="font-display text-3xl font-bold">Entrar na sala</h1>
          <p className="mt-2 text-white/60">
            Digite o código compartilhado pelo anfitrião e seu nome para participar.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">
                Código da sala
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 6),
                  )
                }
                required
                placeholder="EX.: ABC123"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-center font-display text-2xl font-bold tracking-[0.3em] text-white placeholder-white/20 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">
                Seu nome
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                required
                maxLength={50}
                placeholder="Como você quer aparecer?"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Entrando...
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  Entrar na sala
                </>
              )}
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  )
}