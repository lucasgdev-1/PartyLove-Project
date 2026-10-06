import { Link, useNavigate } from 'react-router-dom'
import { Play, LogIn, UserPlus, LogOut } from 'lucide-react'
import { isAuthenticated, getUsername, logout } from '../services/api'

export default function Navbar() {
  const navigate = useNavigate()
  const authed = isAuthenticated()
  const username = getUsername()

  function handleLogout() {
    logout()
    navigate('/')
  }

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
        <div className="flex items-center gap-1 sm:gap-3">
          {authed ? (
            <>
              <Link to="/profile" className="hidden items-center gap-2 sm:flex" title="Editar perfil">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-party-gradient text-sm font-bold text-white">
                  {username.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[120px] truncate text-sm text-white/70">{username}</span>
              </Link>
              <button onClick={handleLogout} className="btn-ghost inline-flex" title="Sair">
                <LogOut className="h-4 w-4 text-fuchsia-300" />
                <span className="btn-ghost-text">Sair</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" aria-label="Entrar" title="Entrar" className="btn-ghost inline-flex !p-2 sm:!px-4">
                <LogIn className="h-4 w-4 text-fuchsia-300" />
                <span className="btn-ghost-text sr-only sm:not-sr-only">Entrar</span>
              </Link>
              <Link to="/register" aria-label="Criar conta" title="Criar conta" className="btn-ghost inline-flex !p-2 sm:!px-4">
                <UserPlus className="h-4 w-4 text-fuchsia-300" />
                <span className="btn-ghost-text sr-only sm:not-sr-only">Criar conta</span>
              </Link>
            </>
          )}
          <Link to="/create" className="btn-primary !px-2 !py-2 sm:!px-4">
            Criar sala
          </Link>
        </div>
      </div>
    </header>
  )
}
