import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, PartyPopper, Copy, Check } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { createRoom, Room } from '../services/api'

const USERNAME_KEY = 'loveparty_username'

export default function CreateRoom() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [hostName, setHostName] = useState('')
  const [isPrivate, setIsPrivate] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<Room | null>(null)
  const [copied, setCopied] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const room = await createRoom({ name, host_name: hostName, is_private: isPrivate })
      localStorage.setItem(USERNAME_KEY, hostName.trim())
      setCreated(room)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a sala')
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    if (!created) return
    await navigator.clipboard.writeText(created.code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (created) {
    return (
      <div className="flex min-h-screen flex-col bg-party-dark">
        <Navbar />
        <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
          <div className="glass-card w-full max-w-md p-8">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-party-gradient">
              <PartyPopper className="h-8 w-8 text-white" />
            </span>
            <h1 className="font-display mt-6 text-2xl font-bold">Sala criada!</h1>
            <p className="mt-2 text-white/60">
              Compartilhe o código abaixo com seus amigos para eles entrarem.
            </p>

            <button
              onClick={handleCopy}
              className="mt-6 flex w-full items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-6 py-5 transition hover:bg-white/10"
            >
              <span className="font-display text-4xl font-extrabold tracking-[0.3em] text-gradient">
                {created.code}
              </span>
              {copied ? (
                <Check className="h-5 w-5 text-emerald-400" />
              ) : (
                <Copy className="h-5 w-5 text-white/50" />
              )}
            </button>

            <p className="mt-4 text-sm text-white/40">
              Sala: <span className="text-white/70">{created.name}</span>
              {created.is_private && ' · Privada'}
            </p>

            <div className="mt-8 flex flex-col gap-3">
              <button
                onClick={() => navigate(`/room/${created.code}`)}
                className="btn-primary w-full"
              >
                Entrar na sala
              </button>
              <Link to="/" className="btn-secondary w-full">
                <ArrowLeft className="h-4 w-4" />
                Voltar ao início
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    )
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
            Monte sua sala e compartilhe o código com quem quiser assistir junto.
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
                placeholder="Ex.: Noite de filmes de terror"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">Seu nome</label>
              <input
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                required
                maxLength={50}
                placeholder="Como você quer aparecer?"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3">
              <span>
                <span className="block text-sm font-medium">Sala privada</span>
                <span className="block text-xs text-white/50">Só entra quem tiver o código</span>
              </span>
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="h-5 w-5 accent-fuchsia-500"
              />
            </label>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {error}
              </p>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full disabled:opacity-60">
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Criando sala...
                </>
              ) : (
                'Criar sala'
              )}
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  )
}