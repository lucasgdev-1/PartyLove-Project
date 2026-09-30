import { Link } from 'react-router-dom'
import { Play, LogIn } from 'lucide-react'

export default function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/5 bg-party-dark/80 backdrop-blur">
      <div className="container-party relative flex h-16 items-center justify-between">
        {/* Logo — esquerda */}
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-party-gradient">
            <Play className="h-4 w-4 text-white" fill="currentColor" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight">
            Love<span className="text-gradient">Party</span>
          </span>
        </Link>

        {/* Links do menu — centralizados no meio EXATO da tela */}
        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-8 text-sm text-white/70 md:flex">
          <a href="#como-funciona" className="nav-link">Como funciona</a>
          <a href="#recursos" className="nav-link">Recursos</a>
        </nav>

        {/* Botões — direita */}
        <div className="flex items-center gap-3">
          <Link to="/join" className="btn-ghost hidden sm:inline-flex">
            <LogIn className="h-4 w-4 text-fuchsia-300" />
            <span className="btn-ghost-text">Entrar</span>
          </Link>
          <Link to="/create" className="btn-primary !px-4 !py-2">
            Criar sala
          </Link>
        </div>
      </div>
    </header>
  )
}