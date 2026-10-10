import { Link } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import Navbar from '../components/Navbar'
import Hero from '../components/Hero'
import PublicRooms from '../components/PublicRooms'
import Features from '../components/Features'
import HowItWorks from '../components/HowItWorks'
import Footer from '../components/Footer'
import ParticlesBackground from '../components/ParticlesBackground'

export default function Landing() {
  return (
    <div className="relative flex min-h-screen flex-col bg-party-dark">
      <ParticlesBackground />
      <Navbar />
      <main className="relative z-10">
        <Hero />
        <PublicRooms />
        <Features />
        <HowItWorks />

        {/* CTA: entrar numa sala como convidado */}
        <section className="container-party pb-16">
          <div className="glass-card flex flex-col items-center gap-4 rounded-3xl p-8 text-center sm:flex-row sm:justify-between sm:text-left">
            <div>
              <h2 className="font-display text-2xl font-bold">
                Quer só assistir?
              </h2>
              <p className="mt-1 text-white/60">
                Entre numa sala como convidado — só precisa do código que o
                anfitrião compartilhou. Sem conta, sem cadastro.
              </p>
            </div>
            <Link to="/join" className="btn-primary shrink-0">
              <LogIn className="h-4 w-4" />
              Entrar numa sala
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}
