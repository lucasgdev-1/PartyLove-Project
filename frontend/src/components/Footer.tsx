import { Link } from 'react-router-dom'
import { Play } from 'lucide-react'

export default function Footer() {
  return (
    <footer className="border-t border-white/5 py-10">
      <div className="container-party flex flex-col items-center justify-between gap-6 sm:flex-row">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-party-gradient">
            <Play className="h-3.5 w-3.5 text-white" fill="currentColor" />
          </span>
          <span className="font-display text-lg font-bold">
            Party<span className="text-gradient">Love</span>
          </span>
        </Link>

        <p className="text-sm text-white/40">
          © {new Date().getFullYear()} PartyLove. Assista junto, sinta junto.
        </p>

        <nav className="flex gap-5 text-sm text-white/50">
          <a href="#recursos" className="transition hover:text-white">Recursos</a>
          <a href="#como-funciona" className="transition hover:text-white">Como funciona</a>
        </nav>
      </div>
    </footer>
  )
}