import { Link } from 'react-router-dom'
import { Heart, Play, Sparkles, UsersRound } from 'lucide-react'
import './Hero.css'

const messages = [
  { name: 'Mari', text: 'Que cena! 😍', initial: 'M', tone: 'rose' },
  { name: 'Lucas', text: 'Tô arrepiado aqui!', initial: 'L', tone: 'blue' },
  { name: 'Ana', text: 'Isso aqui é cinema! 🔥', initial: 'A', tone: 'pink' },
  { name: 'Pedro', text: 'Assistindo junto é outra vibe 💜', initial: 'P', tone: 'violet' },
] as const

export default function Hero() {
  return (
    <section className="landing-hero" aria-labelledby="landing-hero-title">
      <img className="landing-hero-scene" src="/cinema-party-hero-v2.png" alt="" fetchPriority="high" />
      <div className="landing-hero-shade" aria-hidden="true" />

      <div className="landing-hero-copy">
        <span className="landing-hero-eyebrow"><Sparkles size={13} aria-hidden="true" />Filmes, séries e festas em sincronia</span>
        <h1 id="landing-hero-title" className="landing-hero-title">Assista junto. <span>Sinta junto.</span></h1>
        <p className="landing-hero-description">Crie uma sala, convide seus amigos e aperte o play. Todo mundo assiste o mesmo momento — com chat em tempo real, sem perder nenhuma reação.</p>
        <div className="landing-hero-actions">
          <Link to="/create" className="landing-hero-create"><Play size={16} fill="currentColor" aria-hidden="true" />Criar uma sala</Link>
          <Link to="/join" className="landing-hero-join"><UsersRound size={17} aria-hidden="true" />Entrar em uma sala</Link>
        </div>
      </div>

      <div className="landing-hero-chat" aria-label="Exemplos fictícios de mensagens no chat">
        {messages.map(({ name, text, initial, tone }) => (
          <div className="landing-hero-message" key={name}>
            <span className={`landing-hero-avatar landing-hero-avatar-${tone}`} aria-hidden="true">{initial}</span>
            <span className="landing-hero-message-text"><span className="landing-hero-message-name">{name}</span><span>{text}</span></span>
          </div>
        ))}
      </div>
      <Heart className="landing-hero-heart landing-hero-heart-one" aria-hidden="true" />
      <Heart className="landing-hero-heart landing-hero-heart-two" aria-hidden="true" />
    </section>
  )
}
