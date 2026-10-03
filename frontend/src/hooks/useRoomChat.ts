import { useCallback, useEffect, useState } from 'react'
import type { ChatMessageItem, ChatParticipant } from '../components/ChatPanel'

interface TypingParticipant {
  userId: number
  username: string
  expiresAt: number
}

export function useRoomChat(code: string, connected: boolean, currentUserId?: number) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([])
  const [participants, setParticipants] = useState<ChatParticipant[]>([])
  const [blockedParticipants, setBlockedParticipants] = useState<ChatParticipant[]>([])
  const [typing, setTyping] = useState<TypingParticipant[]>([])
  const [error, setError] = useState('')
  const [failedContent, setFailedContent] = useState('')

  useEffect(() => {
    setMessages([])
    setParticipants([])
    setBlockedParticipants([])
    setTyping([])
    setError('')
    setFailedContent('')
  }, [code])

  useEffect(() => {
    if (!connected) setTyping([])
  }, [connected])

  useEffect(() => {
    if (!typing.length) return
    const timer = window.setInterval(() => {
      setTyping((previous) => previous.filter((person) => person.expiresAt > Date.now()))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [typing.length])

  const onMessage = useCallback((message: any) => {
    if (message.type === 'room_state' || message.type === 'participants_updated') {
      const roster: ChatParticipant[] = message.participants ?? []
      setParticipants(roster)
      setBlockedParticipants(message.blockedParticipants ?? [])
      setTyping((previous) => previous.filter((person) => roster.some((p) => p.userId === person.userId)))
    } else if (message.type === 'chat_history') {
      setMessages((previous) => {
        const history: ChatMessageItem[] = message.messages ?? []
        const ids = new Set(history.map((m) => m.id))
        return [...history, ...previous.filter((m) => !ids.has(m.id))].slice(-500)
      })
    } else if (message.type === 'chat_message') {
      setError('')
      setFailedContent('')
      setMessages((previous) => previous.some((m) => m.id === message.id)
        ? previous : [...previous, message].slice(-500))
      setTyping((previous) => previous.filter((person) => person.userId !== message.userId))
    } else if (message.type === 'chat_system') {
      setMessages((previous) => [...previous, {
        id: `system-${crypto.randomUUID()}`, username: message.username,
        content: message.content, createdAt: new Date().toISOString(), system: true,
      }].slice(-500))
    } else if (message.type === 'chat_typing' && message.userId !== currentUserId) {
      setTyping((previous) => {
        const others = previous.filter((person) => person.userId !== message.userId)
        return message.active
          ? [...others, { userId: message.userId, username: message.username, expiresAt: Date.now() + 5000 }]
          : others
      })
    } else if (message.type === 'chat_error') {
      setError(message.message)
      setFailedContent(message.content ?? '')
    }
  }, [currentUserId])

  return { messages, participants, blockedParticipants, typingNames: typing.map((person) => person.username), error, failedContent, onMessage }
}
