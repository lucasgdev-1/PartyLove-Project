import { Link } from 'react-router-dom'
import { Users, MessageSquare, Play, Sparkles } from 'lucide-react'

export default function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[500px] w-[800px] -translate-x-1/2 rounded-full bg-fuchsia-600/20 blur-[120px]" />
      <div className="pointer-events-none absolute right-0 top-40 h-[300px] w-[300px] rounded-full bg-blue-600/20 blur-[100px]" />

      <div className="container-party relative flex flex-col items-center pb-24 pt-20 text-center lg:pt-28">
        <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-medium text-white/70">
          <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
          Filmes, séries e festas em sincronia
        </span>

        <h1 className="font-display max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
          Assista junto. <span className="text-gradient">Sinta junto.</span>
        </h1>

        <p className="mt-6 max-w-xl text-base text-white/60 sm:text-lg">
          Crie uma sala, convide seus amigos e aperte o play. Todo mundo assiste
          o mesmo momento — com chat em tempo real, sem perder nenhuma reação.
        </p>

        <div className="mt-9 flex flex-col items-center gap-3 sm:flex-row">
          <Link to="/create" className="btn-primary">
            <Play className="h-4 w-4" fill="currentColor" />
            Criar uma sala
          </Link>
          <Link to="/join" className="btn-ghost-hero">
            <Users className="h-4 w-4 text-fuchsia-300" />
            <span className="btn-ghost-text">Entrar como convidado</span>
          </Link>
        </div>

        <div className="mt-16 grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="glass-card flex items-center gap-4 p-5 text-left">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple-500/20 text-purple-300">
              <Play className="h-5 w-5" fill="currentColor" />
            </span>
            <div>
              <p className="font-semibold">Sincronizado</p>
              <p className="text-sm text-white/50">Play, pause e seek na mesma hora</p>
            </div>
          </div>
          <div className="glass-card flex items-center gap-4 p-5 text-left">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-fuchsia-500/20 text-fuchsia-300">
              <MessageSquare className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold">Chat ao vivo</p>
              <p className="text-sm text-white/50">Reaja enquanto assiste</p>
            </div>
          </div>
          <div className="glass-card flex items-center gap-4 p-5 text-left">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300">
              <Users className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold">Só para amigos</p>
              <p className="text-sm text-white/50">Salas privadas com código</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}