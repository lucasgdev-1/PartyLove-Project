import { useCallback, useEffect, useState } from 'react'
import type { FloatingReaction } from '../components/VideoReactions'
import { QUICK_REACTIONS } from '../components/VideoReactions'

const HIDDEN_KEY = 'loveparty_hide_video_reactions'

function readHidden(): boolean {
  try { return localStorage.getItem(HIDDEN_KEY) === 'true' } catch { return false }
}

export function useRoomReactions(code: string) {
  const [reactions, setReactions] = useState<FloatingReaction[]>([])
  const [hidden, setHidden] = useState(readHidden)

  useEffect(() => {
    setReactions([])
  }, [code])

  useEffect(() => {
    if (!reactions.length) return
    const timer = window.setInterval(() => {
      setReactions((current) => current.filter((reaction) => Date.now() - reaction.createdAt < 2800))
    }, 500)
    return () => window.clearInterval(timer)
  }, [reactions.length])

  const onMessage = useCallback((message: any) => {
    if (message.type !== 'emoji_reaction' || typeof message.id !== 'string' ||
      typeof message.username !== 'string' || !QUICK_REACTIONS.includes(message.emoji)) return
    setReactions((current) => {
      if (current.some((reaction) => reaction.id === message.id)) return current
      return [...current, { id: message.id, emoji: message.emoji, username: message.username, createdAt: Date.now() }].slice(-15)
    })
  }, [])

  const toggleHidden = useCallback(() => {
    setHidden((current) => {
      const next = !current
      try { localStorage.setItem(HIDDEN_KEY, String(next)) } catch { /* preferência só vale até fechar a aba */ }
      return next
    })
  }, [])

  return { reactions, hidden, toggleHidden, onMessage }
}
