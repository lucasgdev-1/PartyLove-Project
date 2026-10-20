import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, Ban, Check, Clock3, Loader2, MessageCircle, RefreshCw, Send, ShieldCheck, Trash2, UserPlus, UsersRound, X } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  acceptFriendRequest,
  acceptSocialRoomInvite,
  blockSocialUser,
  dismissSocialRoomInvite,
  getSocialBlocks,
  getSocialFriends,
  getSocialRequests,
  getSocialRoomInvites,
  isAuthenticated,
  removeSocialRequest,
  removeFriend,
  sendFriendRequest,
  unblockSocialUser,
  type SocialRoomInvite,
  type SocialRequest,
  type SocialUser,
} from '../services/api'

type Section = 'friends' | 'requests' | 'invites' | 'blocked'
type SocialData = {
  friends: SocialUser[]
  incoming: SocialRequest[]
  outgoing: SocialRequest[]
  blocked: SocialUser[]
  invites: SocialRoomInvite[]
}

const emptyData: SocialData = { friends: [], incoming: [], outgoing: [], blocked: [], invites: [] }

function formatDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(date)
}

function Avatar({ user }: { user: Pick<SocialUser, 'username' | 'avatar_data'> }) {
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-party-gradient text-sm font-bold text-white shadow-[0_0_18px_rgba(217,70,239,.16)]">
      {user.avatar_data ? <img src={user.avatar_data} alt={`Foto de ${user.username}`} className="h-full w-full object-cover" /> : user.username.slice(0, 1).toUpperCase()}
    </span>
  )
}

function EmptyState({ icon: Icon, title, detail }: { icon: typeof UsersRound; title: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-white/[.02] px-5 py-12 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-fuchsia-300/15 bg-fuchsia-400/[.08] text-fuchsia-200"><Icon className="h-5 w-5" /></span>
      <h3 className="mt-4 font-semibold text-white/85">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-white/45">{detail}</p>
    </div>
  )
}

export default function FriendsScreen() {
  const navigate = useNavigate()
  const authed = isAuthenticated()
  const [section, setSection] = useState<Section>('friends')
  const [data, setData] = useState<SocialData>(emptyData)
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [friends, requests, blocks, invites] = await Promise.all([
        getSocialFriends(), getSocialRequests(), getSocialBlocks(), getSocialRoomInvites(),
      ])
      setData({
        friends: friends.friends ?? [],
        incoming: requests.incoming ?? [],
        outgoing: requests.outgoing ?? [],
        blocked: blocks.blocked ?? [],
        invites: invites.incoming ?? [],
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar seus dados sociais.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { if (authed) void load() }, [authed, load])

  useEffect(() => {
    if (!authed) return
    const interval = window.setInterval(() => {
      void getSocialFriends().then((response) => {
        setData((current) => ({ ...current, friends: response.friends ?? [] }))
      }).catch(() => undefined)
    }, 15000)
    return () => window.clearInterval(interval)
  }, [authed])

  async function handleAddFriend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = username.trim()
    if (!value) return
    setSending(true)
    setError('')
    setNotice('')
    try {
      await sendFriendRequest(value)
      setUsername('')
      setNotice(`Solicitação enviada para ${value}.`)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.')
    } finally {
      setSending(false)
    }
  }

  async function performAction(id: number, action: () => Promise<unknown>, success?: string) {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      const result = await action()
      if (result && typeof result === 'object' && 'room_code' in result) {
        navigate(`/room/${encodeURIComponent(String(result.room_code))}`)
        return
      }
      if (success) setNotice(success)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir esta ação.')
    } finally {
      setBusyId(null)
    }
  }

  if (!authed) return <Navigate to="/login" replace state={{ from: '/friends' }} />

  const sections: { id: Section; label: string; count: number; icon: typeof UsersRound }[] = [
    { id: 'friends', label: 'Amigos', count: data.friends.length, icon: UsersRound },
    { id: 'requests', label: 'Solicitações', count: data.incoming.length + data.outgoing.length, icon: UserPlus },
    { id: 'invites', label: 'Convites de sala', count: data.invites.length, icon: MessageCircle },
    { id: 'blocked', label: 'Bloqueados', count: data.blocked.length, icon: ShieldCheck },
  ]

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0414] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_40%_42%_at_12%_20%,rgba(188,55,230,.14),transparent),radial-gradient(ellipse_38%_48%_at_88%_72%,rgba(76,91,225,.12),transparent)]" />
      <Navbar />
      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <button type="button" onClick={() => navigate(-1)} className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3.5 py-2 text-sm text-white/60 transition hover:border-fuchsia-300/30 hover:text-white"><ArrowLeft className="h-4 w-4" />Voltar</button>

        <section className="overflow-hidden rounded-[28px] border border-white/10 bg-[#12091e]/90 shadow-[0_24px_90px_rgba(0,0,0,.38)] backdrop-blur-xl">
          <div className="border-b border-white/[.08] bg-gradient-to-br from-fuchsia-500/[.09] via-transparent to-indigo-500/[.07] px-5 py-7 sm:px-8 sm:py-9">
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-fuchsia-300">Sua comunidade LoveParty</p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
              <div><h1 className="font-display text-3xl font-bold sm:text-4xl">Amigos e convites</h1><p className="mt-2 max-w-xl text-sm leading-6 text-white/55">Encontre sua turma e entre nas sessões para assistir juntos.</p></div>
              <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-2 text-sm text-white/65 transition hover:border-fuchsia-300/30 hover:text-white disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Atualizar</button>
            </div>
            <form onSubmit={handleAddFriend} className="mt-6 flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="friend-username">Nome de usuário</label>
              <input id="friend-username" value={username} onChange={(event) => setUsername(event.target.value)} maxLength={50} autoComplete="off" placeholder="Adicionar pelo nome de usuário" className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-[#1a1028] px-4 py-3 text-sm text-white placeholder-white/35 outline-none transition focus:border-fuchsia-400/60" />
              <button type="submit" disabled={sending || !username.trim()} className="btn-primary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"><UserPlus className="h-4 w-4" />{sending ? 'Enviando...' : 'Adicionar amigo'}</button>
            </form>
          </div>

          <div className="p-4 sm:p-7">
            <div role="tablist" aria-label="Seções sociais" className="mb-5 flex gap-2 overflow-x-auto pb-1">
              {sections.map(({ id, label, count, icon: Icon }) => (
                <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => setSection(id)} className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition ${section === id ? 'border-fuchsia-300/35 bg-fuchsia-400/10 text-fuchsia-100' : 'border-white/[.08] bg-white/[.025] text-white/55 hover:text-white/85'}`}><Icon className="h-4 w-4" />{label}<span className="rounded-full bg-white/[.08] px-1.5 py-0.5 text-[11px] tabular-nums">{count}</span></button>
              ))}
            </div>

            {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300/20 bg-rose-400/[.07] px-4 py-3 text-sm text-rose-100"><span>{error}</span><button type="button" onClick={() => void load()} className="font-semibold underline underline-offset-2">Tentar novamente</button></div>}
            {notice && <p role="status" className="mb-4 rounded-2xl border border-emerald-300/20 bg-emerald-400/[.06] px-4 py-3 text-sm text-emerald-100">{notice}</p>}

            {loading ? (
              <div role="status" className="flex min-h-52 items-center justify-center gap-3 text-sm text-white/55"><Loader2 className="h-5 w-5 animate-spin text-fuchsia-300" />Carregando seus contatos...</div>
            ) : (
              <div role="tabpanel">
                {section === 'friends' && (data.friends.length ? <div className="grid gap-3 sm:grid-cols-2">{data.friends.map((friend) => <article key={friend.user_id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/[.08] bg-white/[.025] p-3.5"><span className="relative"><Avatar user={friend} /><span aria-label={friend.online ? 'Online' : 'Offline'} title={friend.online ? 'Online' : 'Offline'} className={`absolute bottom-0 right-0 z-10 h-3.5 w-3.5 rounded-full border-2 border-[#171021] transition-colors ${friend.online ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.9)]' : 'bg-white/25'}`} /></span><div className="min-w-0 flex-1"><p className="truncate font-semibold text-white/90">{friend.username}</p><p className="mt-0.5 text-xs text-white/40">{friend.online ? 'Online agora' : `Amigo desde ${formatDate(friend.created_at)}`}</p></div><button type="button" title={`Remover ${friend.username} dos amigos`} aria-label={`Remover ${friend.username} dos amigos`} disabled={busyId === friend.user_id} onClick={() => { if (window.confirm(`Remover ${friend.username} dos seus amigos?`)) void performAction(friend.user_id, () => removeFriend(friend.user_id), `${friend.username} foi removido dos seus amigos.`) }} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 text-white/45 transition hover:border-amber-300/30 hover:text-amber-200 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button><button type="button" title={`Bloquear ${friend.username}`} aria-label={`Bloquear ${friend.username}`} disabled={busyId === friend.user_id} onClick={() => void performAction(friend.user_id, () => blockSocialUser(friend.username), `${friend.username} foi bloqueado.`)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 text-white/45 transition hover:border-rose-300/30 hover:text-rose-200 disabled:opacity-50"><Ban className="h-4 w-4" /></button></article>)}</div> : <EmptyState icon={UsersRound} title="Sua lista ainda está vazia" detail="Adicione alguém pelo nome de usuário para começar a montar sua turma." />)}

                {section === 'requests' && <div className="space-y-6">{data.incoming.length === 0 && data.outgoing.length === 0 ? <EmptyState icon={UserPlus} title="Nenhuma solicitação por enquanto" detail="Quando você enviar ou receber um pedido de amizade, ele aparecerá aqui." /> : <>
                  {data.incoming.length > 0 && <section><h2 className="mb-3 text-sm font-semibold text-white/75">Recebidas</h2><div className="grid gap-3 sm:grid-cols-2">{data.incoming.map((request) => <article key={request.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/[.08] bg-white/[.025] p-3.5"><Avatar user={request} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{request.username}</p><p className="text-xs text-white/40">Quer adicionar você</p></div><button type="button" aria-label={`Aceitar solicitação de ${request.username}`} disabled={busyId === request.id} onClick={() => void performAction(request.id, () => acceptFriendRequest(request.id), 'Solicitação aceita.')} className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-400/10 text-emerald-200 transition hover:bg-emerald-400/20 disabled:opacity-50"><Check className="h-4 w-4" /></button><button type="button" aria-label={`Recusar solicitação de ${request.username}`} disabled={busyId === request.id} onClick={() => void performAction(request.id, () => removeSocialRequest(request.id))} className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-white/50 transition hover:border-rose-300/30 hover:text-rose-200 disabled:opacity-50"><X className="h-4 w-4" /></button></article>)}</div></section>}
                  {data.outgoing.length > 0 && <section><h2 className="mb-3 text-sm font-semibold text-white/75">Enviadas</h2><div className="grid gap-3 sm:grid-cols-2">{data.outgoing.map((request) => <article key={request.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/[.08] bg-white/[.025] p-3.5"><Avatar user={request} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{request.username}</p><p className="text-xs text-white/40">Aguardando resposta</p></div><button type="button" aria-label={`Cancelar solicitação para ${request.username}`} disabled={busyId === request.id} onClick={() => void performAction(request.id, () => removeSocialRequest(request.id))} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white/55 transition hover:border-rose-300/30 hover:text-rose-200 disabled:opacity-50">Cancelar</button></article>)}</div></section>}
                </>}</div>}

                {section === 'invites' && (data.invites.length ? <div className="grid gap-3 sm:grid-cols-2">{data.invites.map((invite) => <article key={invite.id} className="rounded-2xl border border-white/[.08] bg-white/[.025] p-4"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-violet-300/15 bg-violet-400/10 text-violet-200"><MessageCircle className="h-4 w-4" /></span><div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{invite.room_name}</h2><div className="mt-1 flex items-center gap-2 text-sm text-white/55"><Avatar user={invite.inviter} /><span>Convite de <span className="text-white/80">{invite.inviter.username}</span></span></div><p className="mt-2 flex items-center gap-1.5 text-xs text-white/35"><Clock3 className="h-3 w-3" />Expira em {formatDate(invite.expires_at)}</p></div></div><div className="mt-4 flex gap-2"><button type="button" disabled={busyId === invite.id} onClick={() => void performAction(invite.id, () => acceptSocialRoomInvite(invite.id))} className="btn-primary inline-flex flex-1 items-center justify-center gap-2 disabled:opacity-50"><Send className="h-4 w-4" />Entrar na sala</button><button type="button" disabled={busyId === invite.id} onClick={() => void performAction(invite.id, () => dismissSocialRoomInvite(invite.id))} className="rounded-xl border border-white/10 px-4 text-sm text-white/55 transition hover:border-white/20 hover:text-white disabled:opacity-50">Dispensar</button></div></article>)}</div> : <EmptyState icon={MessageCircle} title="Nenhum convite de sala" detail="Convites enviados por seus amigos aparecerão aqui." />)}

                {section === 'blocked' && (data.blocked.length ? <div className="grid gap-3 sm:grid-cols-2">{data.blocked.map((user) => <article key={user.user_id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/[.08] bg-white/[.025] p-3.5"><Avatar user={user} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{user.username}</p><p className="mt-0.5 text-xs text-white/40">Usuário bloqueado</p></div><button type="button" disabled={busyId === user.user_id} onClick={() => void performAction(user.user_id, () => unblockSocialUser(user.user_id), `${user.username} foi desbloqueado.`)} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white/55 transition hover:border-fuchsia-300/30 hover:text-fuchsia-100 disabled:opacity-50">Desbloquear</button></article>)}</div> : <EmptyState icon={ShieldCheck} title="Nenhuma pessoa bloqueada" detail="As contas que você bloquear poderão ser gerenciadas nesta seção." />)}
              </div>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}
