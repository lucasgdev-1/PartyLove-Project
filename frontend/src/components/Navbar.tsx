import { Link } from 'react-router-dom'
import { Play } from 'lucide-react'

export default function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/5 bg-party-dark/80 backdrop-blur">
      <div className="container-party flex h-16 items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-party-gradient">
            <Play className="h-4 w-4 text-white" fill="currentColor" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight">
            Party<span className="text-gradient">Love</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-white/70 md:flex">
          <a href="#como-funciona" className="transition hover:text-white">Como funciona</a>
          <a href="#recursos" className="transition hover:text-white">Recursos</a>
        </nav>

        <div className="flex items-center gap-3">
          <Link to="/join" className="btn-secondary hidden !px-4 !py-2 sm:inline-flex">
            Entrar
          </Link>
          <Link to="/create" className="btn-primary !px-4 !py-2">
            Criar sala
          </Link>
        </div>
      </div>
    </header>
  )
}