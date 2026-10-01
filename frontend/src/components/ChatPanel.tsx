import { useEffect, useRef, useState } from 'react'
import { Send, LogOut } from 'lucide-react'

export interface ChatMessageItem {
  id?: number | string
  username: string
  content: string
  createdAt?: string | null
  system?: boolean
}

interface ChatPanelProps {
  messages: ChatMessageItem[]
  currentUsername: string
  onSend: (content: string) => void
}

function formatTime(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ChatPanel({
  messages,
  currentUsername,
  onSend,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onSend(text)
    setDraft('')
  }

  return (
    <div className="flex h-full flex-col">
      <div
        ref={scrollRef}
        className="chat-scroll flex-1 space-y-3 overflow-y-auto pr-2"
      >
        {messages.length === 0 ? (
          <div className="py-8 text-center text-xs text-white/30">
            Nenhuma mensagem ainda — comece você!
          </div>
        ) : (
          messages.map((m) => {
            // Mensagem de sistema (ex.: "fulano deixou a sala")
            if (m.system) {
              return (
                <div
                  key={m.id ?? `sys-${m.username}-${m.createdAt}`}
                  className="flex items-center justify-center gap-1.5 py-0.5"
                >
                  <LogOut className="h-3 w-3 text-white/25" />
                  <span className="text-center text-[11px] italic text-white/35">
                    {m.content}
                  </span>
                </div>
              )
            }

            const mine = m.username === currentUsername
            return (
              <div
                key={m.id ?? `${m.username}-${m.createdAt}-${m.content}`}
                className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}
              >
                {!mine && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-white/70">
                    {m.username.charAt(0).toUpperCase()}
                  </span>
                )}
                <div
                  className={`flex max-w-[80%] flex-col ${mine ? 'items-end' : 'items-start'}`}
                >
                  <span
                    className={`mb-0.5 flex items-baseline gap-1.5 px-1 text-[10px] ${
                      mine ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span className="font-semibold text-white/60">
                      {mine ? 'Você' : m.username}
                    </span>
                    <span className="text-white/25">
                      {formatTime(m.createdAt)}
                    </span>
                  </span>
                  <div
                    className={`break-words rounded-2xl px-3 py-2 text-sm leading-snug ${
                      mine
                        ? 'rounded-br-sm bg-party-gradient text-white'
                        : 'rounded-bl-sm border border-white/10 bg-white/5 text-white/90'
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
      <form
        onSubmit={handleSubmit}
        className="mt-3 flex items-center gap-2 border-t border-white/5 pt-3"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Escreva uma mensagem…"
          maxLength={500}
          className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-fuchsia-400/50 focus:bg-white/[0.07]"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-party-gradient text-white transition enabled:hover:brightness-110 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  )
}