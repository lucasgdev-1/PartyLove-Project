import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, LogIn, Eye, Info } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import ParticlesBackground from '../components/ParticlesBackground'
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
    <div className="relative flex min-h-screen flex-col bg-party-dark">
      <ParticlesBackground />
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>

          <h1 className="font-display text-3xl font-bold">Entrar numa sala</h1>
          <p className="mt-2 text-white/60">
            Digite o código que o anfitrião compartilhou para assistir junto.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">Código da sala</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
                maxLength={8}
                placeholder="Ex.: ABC123"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            {authed ? (
              <div>
                <label className="mb-1.5 block text-sm font-medium text-white/70">Entrando como</label>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-party-gradient text-xs font-bold">
                    {accountName.charAt(0).toUpperCase()}
                  </span>
                  <span className="text-sm">{accountName}</span>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">Seu nome</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    maxLength={40}
                    placeholder="Como você quer aparecer? (opcional)"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
                  />
                  <p className="mt-1.5 text-xs text-white/35">
                    Se deixar em branco, você entra como <span className="text-white/60">Convidado</span>.
                    Um número é adicionado ao final para diferenciar cada pessoa na sala.
                  </p>
                </div>

                <div className="rounded-2xl border border-sky-400/20 bg-sky-400/5 p-4">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-400/15 text-sky-300">
                      <Info className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-sky-200">Você está entrando como convidado</p>
                      <ul className="mt-2 space-y-1.5 text-xs text-white/60">
                        <li className="flex items-start gap-1.5">
                          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300/70" />
                          <span>Você <span className="text-white/80">assiste</span> ao que está passando, mas <span className="text-white/80">não pode dar play ou pause</span> no vídeo.</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300/70" />
                          <span>Se alguém pausar, você sente a pausa; se derem play, volta a tocar — mas você <span className="text-white/80">não controla</span>.</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300/70" />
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
              {loading ? 'Entrando...' : authed ? 'Entrar na sala' : 'Entrar como convidado'}
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  )
}
