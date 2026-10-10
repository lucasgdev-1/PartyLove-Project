import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Send, LogOut, Smile, ArrowDown, MessageCircle } from 'lucide-react'
import EmojiPicker from './EmojiPicker'

export interface ChatMention { userId: number; label: string; start: number; end: number }
export interface ChatParticipant { id: string; userId?: number; username: string; is_guest: boolean; role?: string; chat_muted?: boolean }
export interface ChatMessageItem {
  id?: number | string
  userId?: number
  username: string
  content: string
  createdAt?: string | null
  system?: boolean
  mentions?: ChatMention[]
}
interface ChatPanelProps {
  messages: ChatMessageItem[]
  currentUsername: string
  currentUserId?: number
  participants: ChatParticipant[]
  typingNames: string[]
  connected: boolean
  error?: string
  failedContent?: string
  muted?: boolean
  onSend: (content: string) => void
  onTyping: (active: boolean) => void
}

function relativeTime(iso: string | null | undefined, now: number): string {
  const time = iso ? new Date(iso).getTime() : NaN
  if (!Number.isFinite(time)) return ''
  const minutes = Math.floor(Math.max(0, now - time) / 60000)
  if (!minutes) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  if (minutes < 1440) return `há ${Math.floor(minutes / 60)} h`
  const days = Math.floor(minutes / 1440)
  return `há ${days} ${days === 1 ? 'dia' : 'dias'}`
}

function renderContent(message: ChatMessageItem, currentUserId?: number): ReactNode {
  // O servidor usa pontos Unicode; emojis podem ocupar dois code units em JS.
  const characters = Array.from(message.content)
  const nodes: ReactNode[] = []
  let cursor = 0
  for (const mention of [...(message.mentions ?? [])].sort((a, b) => a.start - b.start)) {
    if (mention.start < cursor || mention.end > characters.length || mention.end <= mention.start) continue
    nodes.push(characters.slice(cursor, mention.start).join(''))
    nodes.push(<mark key={`${mention.start}-${mention.userId}`} className={`rounded px-0.5 font-semibold ${mention.userId === currentUserId ? 'bg-amber-300/20 text-amber-200' : 'bg-white/10 text-fuchsia-200'}`}>{characters.slice(mention.start, mention.end).join('')}</mark>)
    cursor = mention.end
  }
  nodes.push(characters.slice(cursor).join(''))
  return nodes
}

export default function ChatPanel({ messages, currentUsername, currentUserId, participants, typingNames, connected, error, failedContent, muted = false, onSend, onTyping }: ChatPanelProps) {
  const [draft, setDraft] = useState('')
  const [cursor, setCursor] = useState(0)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [mentionsDismissed, setMentionsDismissed] = useState(false)
  const [newMessages, setNewMessages] = useState(0)
  const [now, setNow] = useState(Date.now)
  const scrollRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const atBottomRef = useRef(true)
  const previousIdsRef = useRef(new Set<ChatMessageItem['id']>())
  const typingRef = useRef({ active: false, lastSent: 0, timeout: 0 })
  const onTypingRef = useRef(onTyping)
  onTypingRef.current = onTyping

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const added = messages.filter((message) => !previousIdsRef.current.has(message.id) && !message.system).length
    previousIdsRef.current = new Set(messages.map((message) => message.id))
    if (atBottomRef.current) jumpToBottom()
    else if (added) setNewMessages((count) => count + added)
  }, [messages])
  useEffect(() => () => {
    window.clearTimeout(typingRef.current.timeout)
    if (typingRef.current.active) onTypingRef.current(false)
  }, [])
  useEffect(() => { if (!connected) stopTyping() }, [connected])
  useEffect(() => {
    if (!emojiOpen) return
    function onPointer(event: PointerEvent) {
      if (!composerRef.current?.contains(event.target as Node)) setEmojiOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [emojiOpen])

  function stopTyping() {
    window.clearTimeout(typingRef.current.timeout)
    if (typingRef.current.active) onTypingRef.current(false)
    typingRef.current.active = false
  }
  function signalTyping(text: string) {
    if (!connected || !text.trim()) { stopTyping(); return }
    const time = Date.now()
    if (!typingRef.current.active || time - typingRef.current.lastSent >= 1500) {
      onTypingRef.current(true)
      typingRef.current.active = true
      typingRef.current.lastSent = time
    }
    window.clearTimeout(typingRef.current.timeout)
    typingRef.current.timeout = window.setTimeout(stopTyping, 3000)
  }
  function jumpToBottom() {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
    atBottomRef.current = true
    setNewMessages(0)
  }
  function insertText(text: string, from = inputRef.current?.selectionStart ?? cursor, to = inputRef.current?.selectionEnd ?? cursor) {
    const next = draft.slice(0, from) + text + draft.slice(to)
    if (next.length > 500) return
    setDraft(next)
    setCursor(from + text.length)
    signalTyping(next)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(from + text.length, from + text.length)
    })
  }
  const mentionQuery = draft.slice(0, cursor).match(/(?:^|\s)@([^\s@]*)$/u)
  const suggestions = mentionQuery && !mentionsDismissed ? participants.filter((participant) => participant.userId !== currentUserId && participant.username.toLocaleLowerCase().startsWith(mentionQuery[1].toLocaleLowerCase())).slice(0, 5) : []
  const selectedMention = Math.min(mentionIndex, Math.max(0, suggestions.length - 1))
  function insertMention(participant: ChatParticipant) {
    insertText(`@${participant.username} `, draft.lastIndexOf('@', cursor - 1), cursor)
    setMentionIndex(0)
  }
  const typingText = typingNames.length === 1 ? `${typingNames[0]} está digitando…`
    : typingNames.length === 2 ? `${typingNames.join(' e ')} estão digitando…`
      : typingNames.length > 2 ? `${typingNames.slice(0, 2).join(', ')} e mais ${typingNames.length - 2} estão digitando…` : ''

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} onScroll={() => {
        const el = scrollRef.current
        if (!el) return
        atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        if (atBottomRef.current) setNewMessages(0)
      }} className="chat-scroll min-h-0 flex-1 space-y-3 overflow-y-auto pr-2">
        {!messages.length ? <div className="flex h-full min-h-44 flex-col items-center justify-center px-4 py-8 text-center"><span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-fuchsia-300/25 bg-fuchsia-300/[0.06] text-fuchsia-300/80"><MessageCircle className="h-6 w-6" /></span><p className="text-xs font-medium text-white/65">Nenhuma mensagem ainda</p><p className="mt-1 text-[11px] leading-relaxed text-white/40">Seja a primeira pessoa a conversar com a galera! <span className="text-fuchsia-300">♥</span></p></div> : messages.map((message) => {
          if (message.system) return <div key={message.id} className="flex items-center justify-center gap-1.5 py-0.5"><LogOut className="h-3 w-3 text-white/25" /><span className="text-center text-[11px] italic text-white/35">{message.content}</span></div>
          const mine = message.userId !== undefined ? message.userId === currentUserId : message.username === currentUsername
          const mentioned = message.mentions?.some((mention) => mention.userId === currentUserId)
          return (
            <div key={message.id} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
              {!mine && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-white/70">{message.username.charAt(0).toUpperCase()}</span>}
              <div className={`flex max-w-[85%] min-w-0 flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <span className={`mb-0.5 flex items-baseline gap-1.5 px-1 text-[10px] ${mine ? 'flex-row-reverse' : ''}`}>
                  <span className="font-semibold text-white/60">{mine ? 'Você' : message.username}</span>
                  <time dateTime={message.createdAt ?? undefined} title={message.createdAt ? new Date(message.createdAt).toLocaleString('pt-BR') : undefined} aria-label={message.createdAt ? new Date(message.createdAt).toLocaleString('pt-BR') : undefined} tabIndex={0} className="text-white/35">{relativeTime(message.createdAt, now)}</time>
                </span>
                <div className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm leading-snug ${mine ? 'rounded-br-sm bg-party-gradient text-white' : 'rounded-bl-sm border border-white/10 bg-white/5 text-white/90'} ${mentioned ? 'ring-1 ring-amber-300/50' : ''}`}>{renderContent(message, currentUserId)}</div>
              </div>
            </div>
          )
        })}
      </div>
      {newMessages > 0 && <button type="button" onClick={jumpToBottom} className="mt-2 flex items-center justify-center gap-1 rounded-lg bg-fuchsia-500/20 py-1 text-xs text-fuchsia-200"><ArrowDown className="h-3 w-3" />{newMessages} {newMessages === 1 ? 'nova mensagem' : 'novas mensagens'}</button>}
      <div aria-live="polite" className="mt-1 min-h-4 shrink-0 truncate text-[10px] text-white/45">{muted ? 'Você foi silenciado pelo anfitrião.' : connected ? typingText : 'Reconectando ao chat…'}</div>
      {error && <p role="alert" className="mt-1 text-xs text-red-300">{error} {failedContent && <button type="button" onClick={() => { setDraft(failedContent); setCursor(failedContent.length); inputRef.current?.focus() }} className="underline">Recuperar texto</button>}</p>}
      <form ref={composerRef} onSubmit={(event) => {
        event.preventDefault()
        const text = draft.trim()
        if (!text || !connected || muted) return
        onSend(text)
        stopTyping()
        setDraft('')
        setCursor(0)
        setEmojiOpen(false)
      }} onKeyDown={(event) => { if (event.key === 'Escape') { setEmojiOpen(false); setMentionsDismissed(true); inputRef.current?.focus() } }} className="relative mt-1 flex shrink-0 items-center gap-1.5 border-t border-white/5 pt-2">
        {emojiOpen && <EmojiPicker onSelect={(emoji) => { insertText(emoji); setEmojiOpen(false) }} />}
        {!emojiOpen && suggestions.length > 0 && <div id="chat-mentions" role="listbox" aria-label="Mencionar participante" className="absolute bottom-full left-0 z-20 mb-2 w-full rounded-xl border border-white/15 bg-party-dark p-1 shadow-xl">
          {suggestions.map((participant, index) => <button key={participant.userId} id={`chat-mention-${participant.userId}`} type="button" role="option" aria-selected={index === selectedMention} onMouseDown={(event) => event.preventDefault()} onClick={() => insertMention(participant)} className={`block w-full truncate rounded-lg px-3 py-2 text-left text-xs ${index === selectedMention ? 'bg-fuchsia-500/20 text-fuchsia-200' : 'text-white/70 hover:bg-white/10'}`}>@{participant.username}</button>)}
        </div>}
        <button type="button" aria-label="Escolher emoji" aria-expanded={emojiOpen} onMouseDown={(event) => event.preventDefault()} onClick={() => setEmojiOpen((open) => !open)} className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"><Smile className="h-4 w-4" /></button>
        <input ref={inputRef} value={draft} disabled={muted} onChange={(event) => { setDraft(event.target.value); setCursor(event.target.selectionStart ?? event.target.value.length); setMentionIndex(0); setMentionsDismissed(false); signalTyping(event.target.value) }} onSelect={(event) => setCursor(event.currentTarget.selectionStart ?? 0)} onBlur={stopTyping} onKeyDown={(event) => {
          if (emojiOpen || !suggestions.length) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setMentionIndex((selectedMention + (event.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length)
          } else if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); insertMention(suggestions[selectedMention]) }
        }} aria-label="Mensagem" role="combobox" aria-autocomplete="list" aria-expanded={!emojiOpen && suggestions.length > 0} aria-controls="chat-mentions" aria-activedescendant={!emojiOpen && suggestions.length ? `chat-mention-${suggestions[selectedMention].userId}` : undefined} placeholder="Mensagem ou @menção…" maxLength={500} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-fuchsia-400/50 focus:bg-white/[0.07]" />
        <button type="submit" aria-label="Enviar mensagem" disabled={!draft.trim() || !connected || muted} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-party-gradient text-white transition enabled:hover:brightness-110 disabled:opacity-40"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  )
}
