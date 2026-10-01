import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, Save } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import {
  getMe,
  updateProfile,
  setAuth,
  getUsername,
  isAuthenticated,
} from '../services/api'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ProfileScreen() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [originalUsername, setOriginalUsername] = useState('')
  const [originalEmail, setOriginalEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true })
      return
    }
    getMe()
      .then((data) => {
        setUsername(data.username)
        setEmail(data.email ?? '')
        setOriginalUsername(data.username)
        setOriginalEmail(data.email ?? '')
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Erro ao carregar perfil'),
      )
      .finally(() => setLoading(false))
  }, [navigate])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSuccess('')

    const payload: Record<string, string> = {}

    // Nome de usuário — só envia se mudou
    if (username.trim() !== originalUsername) {
      payload.username = username.trim()
    }

    // E-mail — só envia se mudou E for válido
    if (email.trim() !== originalEmail) {
      if (!EMAIL_RE.test(email.trim())) {
        setError('Digite um e-mail válido')
        return
      }
      payload.email = email.trim()
    }

    // Senha — só processa se o usuário preencheu algum campo de senha
    if (currentPassword || newPassword || confirmPassword) {
      if (!newPassword) {
        setError('Informe a nova senha para alterá-la')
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
      if (!currentPassword) {
        setError('Informe a senha atual para confirmar a alteração')
        return
      }
      payload.current_password = currentPassword
      payload.new_password = newPassword
    }

    // Nada mudou → avisa e não chama a API
    if (Object.keys(payload).length === 0) {
      setSuccess('Nenhuma alteração para salvar.')
      return
    }

    setSaving(true)
    try {
      const data = await updateProfile(payload)
      setAuth(data.access_token, data.username)
      setOriginalUsername(data.username)
      setOriginalEmail(email.trim())
      setSuccess('Perfil atualizado com sucesso!')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar o perfil')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-party-dark">
        <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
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

          <h1 className="font-display text-3xl font-bold">Editar perfil</h1>
          <p className="mt-2 text-white/60">
            Atualize seu nome de usuário, e-mail ou senha.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">Nome de usuário</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                maxLength={50}
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-white/70">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={255}
                placeholder="voce@email.com"
                className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]"
              />
            </div>

            <div className="border-t border-white/10 pt-5">
              <p className="mb-1 text-sm font-medium text-white/70">Alterar senha</p>
              <p className="mb-4 text-xs text-white/40">
                Preencha a senha atual e a nova senha para trocar. Se não quiser trocar, deixe em branco.
              </p>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">Senha atual</label>
                  <PasswordInput
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Sua senha atual"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">Nova senha</label>
                  <PasswordInput
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={6}
                    placeholder="Mínimo de 6 caracteres"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-white/70">Confirmar nova senha</label>
                  <PasswordInput
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={6}
                    placeholder="Repita a nova senha"
                  />
                </div>
              </div>
            </div>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {error}
              </p>
            )}
            {success && (
              <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                {success}
              </p>
            )}

            <button type="submit" disabled={saving} className="btn-primary w-full disabled:opacity-60">
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  )
}