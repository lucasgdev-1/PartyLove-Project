import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Camera, Check, Clock3, History, ImagePlus, Loader2, Save, ShieldCheck, UserRound, X } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PasswordInput from '../components/PasswordInput'
import { cacheAvatarData, getMe, updateProfile, setAuth, isAuthenticated } from '../services/api'
import { getRecentRooms, renameRecentRoomsAccount, type RecentRoom } from '../services/recentRooms'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const AVATAR_MAX_FILE_SIZE = 6 * 1024 * 1024
const AVATAR_SIZE = 384

async function prepareAvatar(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Escolha uma imagem JPG, PNG ou WebP')
  }
  if (file.size > AVATAR_MAX_FILE_SIZE) {
    throw new Error('A imagem deve ter no máximo 6 MB')
  }

  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode()

    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_SIZE
    canvas.height = AVATAR_SIZE
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível processar esta imagem')

    const crop = Math.min(image.naturalWidth, image.naturalHeight)
    const left = (image.naturalWidth - crop) / 2
    const top = (image.naturalHeight - crop) / 2
    context.drawImage(image, left, top, crop, crop, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
    return canvas.toDataURL('image/jpeg', 0.84)
  } finally {
    URL.revokeObjectURL(source)
  }
}

export default function ProfileScreen() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const [avatar, setAvatar] = useState('')
  const [originalAvatar, setOriginalAvatar] = useState('')
  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>([])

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
        setAvatar(data.avatar_data ?? '')
        setOriginalAvatar(data.avatar_data ?? '')
        setRecentRooms(getRecentRooms(data.username))
        cacheAvatarData(data.username, data.avatar_data ?? '')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Erro ao carregar perfil'))
      .finally(() => setLoading(false))
  }, [navigate])

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setAvatarError('')
    setSuccess('')
    try {
      const image = await prepareAvatar(file)
      setAvatar(image)
      setSuccess('Prévia atualizada. Salve as alterações para aplicar a nova foto.')
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Não foi possível carregar a foto')
    }
  }

  function handleRemoveAvatar() {
    setAvatar('')
    setAvatarError('')
    setSuccess('Foto removida da prévia. Salve as alterações para confirmar.')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSuccess('')

    const payload: Record<string, string> = {}

    if (username.trim() !== originalUsername) payload.username = username.trim()
    if (avatar !== originalAvatar) payload.avatar_data = avatar

    if (email.trim() !== originalEmail) {
      if (!EMAIL_RE.test(email.trim())) {
        setError('Digite um e-mail válido')
        return
      }
      payload.email = email.trim()
    }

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

    if (Object.keys(payload).length === 0) {
      setSuccess('Nenhuma alteração para salvar.')
      return
    }

    setSaving(true)
    try {
      const data = await updateProfile(payload)
      renameRecentRoomsAccount(originalUsername, data.username)
      setAuth(data.access_token, data.username)
      setOriginalUsername(data.username)
      setOriginalEmail(email.trim())
      setOriginalAvatar(avatar)
      setRecentRooms(getRecentRooms(data.username))
      cacheAvatarData(data.username, avatar)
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
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <style>{`
        @keyframes profile-ambient-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) scale(.96); }
          50% { transform: translate3d(4%, -4%, 0) scale(1.06); }
        }
        @keyframes profile-particle-float {
          0% { transform: translate3d(0, 24px, 0) scale(.7); opacity: 0; }
          15% { opacity: var(--particle-opacity); }
          80% { opacity: var(--particle-opacity); }
          100% { transform: translate3d(var(--particle-drift), -105vh, 0) scale(1.15); opacity: 0; }
        }
        @keyframes profile-particle-twinkle {
          0%, 100% { opacity: .24; transform: scale(.75); }
          50% { opacity: .9; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .profile-ambient-orb, .profile-particle { animation: none !important; }
        }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_45%_at_50%_0%,rgba(154,45,190,.12),transparent_100%)]" />
      <div aria-hidden="true" className="profile-ambient-orb pointer-events-none absolute -left-[12rem] top-[14%] h-[34rem] w-[40rem] rounded-full opacity-70 [background:radial-gradient(ellipse,rgba(210,54,231,.14)_0%,rgba(117,55,203,.08)_42%,transparent_72%)] [animation:profile-ambient-drift_28s_ease-in-out_infinite] [will-change:transform]" />
      <div aria-hidden="true" className="profile-ambient-orb pointer-events-none absolute -right-[14rem] bottom-[2%] h-[36rem] w-[42rem] rounded-full opacity-65 [background:radial-gradient(ellipse,rgba(63,93,225,.14)_0%,rgba(139,55,202,.07)_44%,transparent_73%)] [animation:profile-ambient-drift_34s_ease-in-out_infinite_reverse] [will-change:transform]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="profile-particle absolute bottom-[-8px] left-[12%] h-1 w-1 rounded-full bg-fuchsia-100 shadow-[0_0_12px_3px_rgba(232,121,249,.55)] [--particle-opacity:.62] [--particle-drift:28px] [animation:profile-particle-float_17s_ease-in_1s_infinite] [will-change:transform,opacity]" />
        <span className="profile-particle absolute bottom-[-8px] left-[31%] h-[3px] w-[3px] rounded-full bg-violet-100 shadow-[0_0_10px_3px_rgba(192,132,252,.5)] [--particle-opacity:.48] [--particle-drift:-22px] [animation:profile-particle-float_21s_ease-in_7s_infinite] [will-change:transform,opacity]" />
        <span className="profile-particle absolute bottom-[-8px] left-[57%] h-1 w-1 rounded-full bg-indigo-100 shadow-[0_0_12px_3px_rgba(129,140,248,.5)] [--particle-opacity:.58] [--particle-drift:34px] [animation:profile-particle-float_19s_ease-in_3s_infinite] [will-change:transform,opacity]" />
        <span className="profile-particle absolute bottom-[-8px] left-[78%] h-[3px] w-[3px] rounded-full bg-fuchsia-100 shadow-[0_0_10px_3px_rgba(232,121,249,.5)] [--particle-opacity:.52] [--particle-drift:-30px] [animation:profile-particle-float_23s_ease-in_11s_infinite] [will-change:transform,opacity]" />
        <span className="profile-particle absolute left-[22%] top-[24%] h-1 w-1 rounded-full bg-white shadow-[0_0_12px_3px_rgba(255,255,255,.38)] [animation:profile-particle-twinkle_5.8s_ease-in-out_infinite] [will-change:transform,opacity]" />
        <span className="profile-particle absolute left-[86%] top-[68%] h-[3px] w-[3px] rounded-full bg-blue-100 shadow-[0_0_10px_3px_rgba(129,140,248,.48)] [animation:profile-particle-twinkle_7s_ease-in-out_1.7s_infinite] [will-change:transform,opacity]" />
      </div>
      <Navbar />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
        <div className="w-full max-w-3xl">
          <Link to="/" className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3.5 py-2 text-sm text-white/60 transition hover:border-fuchsia-300/30 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Voltar ao início
          </Link>

          <section className="overflow-hidden rounded-[28px] border border-white/10 bg-[#12091e]/90 shadow-[0_24px_90px_rgba(0,0,0,.42)] backdrop-blur-xl">
            <div className="relative border-b border-white/[.08] bg-gradient-to-br from-fuchsia-500/[.10] via-transparent to-indigo-500/[.08] px-5 pb-6 pt-7 text-center sm:px-8 sm:pb-7">
              <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 h-40 w-72 -translate-x-1/2 rounded-full bg-fuchsia-500/[.10] blur-3xl" />
              <div className="relative mx-auto h-28 w-28 sm:h-32 sm:w-32">
                <div className="h-full w-full overflow-hidden rounded-full bg-gradient-to-br from-fuchsia-400 via-violet-500 to-indigo-500 p-[3px] shadow-[0_0_42px_rgba(190,70,245,.27)]">
                  <div className="grid h-full w-full place-items-center overflow-hidden rounded-full border-4 border-[#160d23] bg-[#21132f]">
                    {avatar ? <img src={avatar} alt={`Foto de perfil de ${username || 'usuário'}`} className="h-full w-full object-cover" /> : <span className="font-display text-4xl font-bold text-white">{username.charAt(0).toUpperCase() || <UserRound className="h-10 w-10 text-white/75" />}</span>}
                  </div>
                </div>
                <button type="button" onClick={() => fileInputRef.current?.click()} aria-label="Escolher foto de perfil" title="Escolher foto de perfil" className="absolute bottom-0 right-0 grid h-10 w-10 place-items-center rounded-full border-[3px] border-[#12091e] bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-lg transition hover:scale-105 hover:brightness-110">
                  <Camera className="h-4 w-4" />
                </button>
                <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarChange} className="sr-only" aria-label="Enviar foto de perfil" />
              </div>
              <div className="relative mt-4 flex items-center justify-center gap-2">
                <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-300/[.08] px-3.5 py-2 text-xs font-semibold text-fuchsia-100 transition hover:border-fuchsia-300/40 hover:bg-fuchsia-300/[.14]">
                  <ImagePlus className="h-3.5 w-3.5" /> {avatar ? 'Trocar foto' : 'Adicionar foto'}
                </button>
                {avatar && <button type="button" onClick={handleRemoveAvatar} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3 py-2 text-xs font-medium text-white/60 transition hover:border-rose-300/30 hover:text-rose-200"><X className="h-3.5 w-3.5" /> Remover</button>}
              </div>
              <p className="relative mt-2 text-[11px] text-white/35">JPG, PNG ou WebP · até 6 MB · salva na sua conta</p>
              <p className="relative mt-4 text-xs font-semibold uppercase tracking-[.2em] text-fuchsia-300">Sua conta LoveParty</p>
              <h1 className="relative mt-1 font-display text-2xl font-bold sm:text-3xl">Editar perfil</h1>
              <p className="relative mt-1 text-center text-sm text-white/55">Personalize sua conta e mantenha seus dados atualizados.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-8">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-username" className="mb-1.5 block text-center text-sm font-semibold text-white/75">Nome de usuário</label>
                  <input id="profile-username" type="text" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={50} autoComplete="username" className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-3 text-center text-sm text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]" />
                </div>
                <div>
                  <label htmlFor="profile-email" className="mb-1.5 block text-center text-sm font-semibold text-white/75">E-mail</label>
                  <input id="profile-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} placeholder="voce@email.com" autoComplete="email" className="w-full rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-3 text-center text-sm text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60 focus:bg-white/[0.07]" />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[.08] bg-white/[.025] p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-violet-300/15 bg-violet-400/10 text-violet-200"><ShieldCheck className="h-4 w-4" /></span>
                  <div>
                    <p className="text-sm font-semibold text-white/85">Segurança da conta</p>
                    <p className="mt-1 text-xs text-white/40">Deixe os campos vazios se não quiser trocar sua senha.</p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label htmlFor="profile-current-password" className="mb-1.5 block text-sm font-medium text-white/70">Senha atual</label>
                    <PasswordInput id="profile-current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Sua senha atual" autoComplete="current-password" className="rounded-2xl bg-[#1a1028] py-3 text-left text-sm lg:text-xs" />
                  </div>
                  <div>
                    <label htmlFor="profile-new-password" className="mb-1.5 block text-sm font-medium text-white/70">Nova senha</label>
                    <PasswordInput id="profile-new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={6} placeholder="Mínimo de 6 caracteres" autoComplete="new-password" className="rounded-2xl bg-[#1a1028] py-3 text-left text-sm lg:text-xs" />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label htmlFor="profile-confirm-password" className="mb-1.5 block text-sm font-medium text-white/70">Confirmar nova senha</label>
                    <PasswordInput id="profile-confirm-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={6} placeholder="Repita a nova senha" autoComplete="new-password" className="rounded-2xl bg-[#1a1028] py-3 text-left text-sm lg:text-xs" />
                  </div>
                </div>
              </div>

              {avatarError && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[.08] px-4 py-3 text-sm text-red-200">{avatarError}</p>}
              {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[.08] px-4 py-3 text-sm text-red-200">{error}</p>}
              {success && <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[.07] px-4 py-3 text-sm text-emerald-200"><Check className="h-4 w-4 shrink-0" />{success}</p>}

              <button type="submit" disabled={saving} className="btn-primary min-h-12 w-full rounded-2xl disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </form>
            <section aria-labelledby="recent-rooms-heading" className="border-t border-white/[.08] px-5 py-5 sm:px-8 sm:py-6">
              <div className="mb-4 flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-fuchsia-300/15 bg-fuchsia-400/[.08] text-fuchsia-200"><History className="h-4 w-4" /></span>
                <div>
                  <h2 id="recent-rooms-heading" className="text-sm font-semibold text-white/90">Salas recentes</h2>
                  <p className="mt-0.5 text-xs text-white/40">Salas que você acessou com esta conta neste dispositivo.</p>
                </div>
              </div>
              {recentRooms.length ? (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {recentRooms.map((room) => <RecentRoomLink key={room.code} room={room} />)}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-white/[.1] bg-white/[.02] px-4 py-4 text-center text-xs text-white/45">As salas acessadas com sua conta aparecerão aqui.</p>
              )}
            </section>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}

function RecentRoomLink({ room }: { room: RecentRoom }) {
  const visitedAt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(room.visitedAt))
  return (
    <li>
      <Link to={`/room/${encodeURIComponent(room.code)}`} aria-label={`Abrir sala ${room.name}`} className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/[.08] bg-white/[.025] px-3.5 py-3 transition hover:border-fuchsia-300/25 hover:bg-fuchsia-300/[.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300/70">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-fuchsia-300/[.08] text-fuchsia-200"><Clock3 className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-white/85">{room.name}</span>
          <span className="mt-0.5 block text-[11px] text-white/40">{room.code} · {visitedAt}</span>
        </span>
        <ArrowUpRight className="h-4 w-4 shrink-0 text-white/35 transition group-hover:text-fuchsia-200" />
      </Link>
    </li>
  )
}
