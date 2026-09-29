import { Link } from 'react-router-dom'
import { ArrowLeft, Hammer } from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'

export default function JoinRoom() {
  return (
    <div className="flex min-h-screen flex-col bg-party-dark">
      <Navbar />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-party-gradient">
          <Hammer className="h-8 w-8 text-white" />
        </span>
        <h1 className="font-display mt-6 text-3xl font-bold">Entrar na sala</h1>
        <p className="mt-3 max-w-md text-white/60">
          Esta tela faz parte de uma próxima etapa (ETAPA 4). Em breve você vai entrar com o código da sala.
        </p>
        <Link to="/" className="btn-secondary mt-8">
          <ArrowLeft className="h-4 w-4" />
          Voltar ao início
        </Link>
      </main>
      <Footer />
    </div>
  )
}