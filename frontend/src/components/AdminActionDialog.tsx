import { useEffect, useRef } from 'react'
import { AlertTriangle, Check, Crown, Shield, UserMinus } from 'lucide-react'

export type AdminAction =
  | 'admin_transfer'
  | 'admin_remove'
  | 'admin_unblock'
  | 'admin_mute_chat'
  | 'admin_unmute_chat'

interface AdminActionDialogProps {
  action: AdminAction
  targetUsername: string
  canConfirm: boolean
  onCancel: () => void
  onConfirm: () => void
}

const ACTION_COPY: Record<AdminAction, {
  title: string
  description: (username: string) => string
  confirmLabel: string
  tone: 'amber' | 'red' | 'emerald' | 'fuchsia'
}> = {
  admin_transfer: {
    title: 'Transferir a coroa?',
    description: (username) => `${username} se tornará anfitrião e você deixará de administrar a sala.`,
    confirmLabel: 'Transferir coroa',
    tone: 'amber',
  },
  admin_remove: {
    title: 'Remover participante?',
    description: (username) => `${username} será removido da sala e não poderá voltar com esta mesma identidade até ser desbloqueado.`,
    confirmLabel: 'Remover da sala',
    tone: 'red',
  },
  admin_unblock: {
    title: 'Desbloquear participante?',
    description: (username) => `${username} poderá entrar novamente nesta sala.`,
    confirmLabel: 'Desbloquear',
    tone: 'emerald',
  },
  admin_mute_chat: {
    title: 'Bloquear mensagens no chat?',
    description: (username) => `${username} não poderá enviar mensagens no chat, mas continuará assistindo à reprodução.`,
    confirmLabel: 'Bloquear chat',
    tone: 'fuchsia',
  },
  admin_unmute_chat: {
    title: 'Liberar mensagens no chat?',
    description: (username) => `${username} poderá voltar a enviar mensagens no chat da sala.`,
    confirmLabel: 'Liberar chat',
    tone: 'emerald',
  },
}

const TONE_STYLES = {
  amber: {
    icon: 'border-amber-300/20 bg-amber-300/10 text-amber-200',
    button: 'border-amber-300/20 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25 focus-visible:ring-amber-300',
  },
  red: {
    icon: 'border-red-300/20 bg-red-300/10 text-red-200',
    button: 'border-red-300/20 bg-red-500/15 text-red-100 hover:bg-red-500/25 focus-visible:ring-red-300',
  },
  emerald: {
    icon: 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200',
    button: 'border-emerald-300/20 bg-emerald-400/15 text-emerald-100 hover:bg-emerald-400/25 focus-visible:ring-emerald-300',
  },
  fuchsia: {
    icon: 'border-fuchsia-300/20 bg-fuchsia-300/10 text-fuchsia-200',
    button: 'border-fuchsia-300/20 bg-fuchsia-400/15 text-fuchsia-100 hover:bg-fuchsia-400/25 focus-visible:ring-fuchsia-300',
  },
}

export default function AdminActionDialog({
  action,
  targetUsername,
  canConfirm,
  onCancel,
  onConfirm,
}: AdminActionDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const confirmButtonRef = useRef<HTMLButtonElement>(null)
  const copy = ACTION_COPY[action]
  const tone = TONE_STYLES[copy.tone]
  const Icon = action === 'admin_transfer'
    ? Crown
    : action === 'admin_remove'
      ? UserMinus
      : action === 'admin_unblock' || action === 'admin_unmute_chat'
        ? Shield
        : AlertTriangle

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    cancelButtonRef.current?.focus()
    return () => previouslyFocused?.focus()
  }, [])

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }
    if (event.key === 'Tab' && !event.shiftKey && document.activeElement === confirmButtonRef.current) {
      event.preventDefault()
      cancelButtonRef.current?.focus()
    } else if (event.key === 'Tab' && event.shiftKey && document.activeElement === cancelButtonRef.current) {
      event.preventDefault()
      if (canConfirm) confirmButtonRef.current?.focus()
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="admin-action-title"
        aria-describedby="admin-action-description"
        onKeyDown={handleKeyDown}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#10091a] shadow-2xl shadow-black/50"
      >
        <div className="flex items-start gap-4 p-5 sm:p-6">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${tone.icon}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id="admin-action-title" className="font-display text-lg font-bold text-white">
              {copy.title}
            </h2>
            <p id="admin-action-description" className="mt-2 text-sm leading-relaxed text-white/60">
              {copy.description(targetUsername)}
            </p>
          </div>
        </div>

        {!canConfirm && (
          <p role="status" className="mx-5 mb-1 rounded-lg border border-amber-300/15 bg-amber-300/5 px-3 py-2 text-xs text-amber-100/80 sm:mx-6">
            A sala desconectou. Reconecte antes de confirmar esta ação.
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-white/5 bg-white/[0.02] p-4 sm:flex-row sm:justify-end sm:px-6">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-white/70 transition hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            Cancelar
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40 ${tone.button}`}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {copy.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
