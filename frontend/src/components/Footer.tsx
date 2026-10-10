import { Link, useLocation } from 'react-router-dom'
import { Play } from 'lucide-react'

function openGuide(type: 'how' | 'features') {
  window.dispatchEvent(new CustomEvent('loveparty:open-guide', { detail: type }))
}

export default function Footer() {
  const location = useLocation()
  const isRoomPage = location.pathname.startsWith('/room/')
  return (
    <footer className="relative mt-auto overflow-hidden border-t border-white/[0.07] bg-[#090311]/65">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-fuchsia-400/50 to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(ellipse_at_top,rgba(168,85,247,0.08),transparent_70%)]" />
      <div className="container-party relative flex flex-col items-center justify-between gap-5 py-6 sm:flex-row sm:gap-4 sm:py-5">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-party-gradient shadow-[0_0_16px_rgba(217,70,239,0.2)]">
            <Play className="h-3.5 w-3.5 text-white" fill="currentColor" />
          </span>
          <span className="font-display text-lg font-bold">
            Love<span className="text-gradient">Party</span>
          </span>
        </Link>

        <p className="order-3 text-xs font-medium tracking-[0.04em] text-white/50 sm:order-2">
          © 2026 JogaeStudio. Todos os direitos reservados.
        </p>

        <nav aria-label="Links do rodapé" className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.025] p-1 text-sm text-white/55 sm:order-3">
          {isRoomPage ? (
            <>
              <button type="button" onClick={() => openGuide('features')} className="rounded-full px-3 py-1.5 transition hover:bg-white/[0.06] hover:text-white">Recursos</button>
              <button type="button" onClick={() => openGuide('how')} className="rounded-full px-3 py-1.5 transition hover:bg-white/[0.06] hover:text-white">Como funciona</button>
            </>
          ) : (
            <>
              <a href={location.pathname === '/' ? '#recursos' : '/#recursos'} className="rounded-full px-3 py-1.5 transition hover:bg-white/[0.06] hover:text-white">Recursos</a>
              <a href={location.pathname === '/' ? '#como-funciona' : '/#como-funciona'} className="rounded-full px-3 py-1.5 transition hover:bg-white/[0.06] hover:text-white">Como funciona</a>
            </>
          )}
        </nav>
      </div>
    </footer>
  )
}
