import { Repeat, MessageSquare, Lock, Smartphone } from 'lucide-react'

const features = [
  {
    icon: Repeat,
    color: 'bg-purple-500/20 text-purple-300',
    title: 'Sincronização perfeita',
    description: 'Todo mundo na mesma cena. Atraso ou drift são corrigidos automaticamente.',
  },
  {
    icon: MessageSquare,
    color: 'bg-fuchsia-500/20 text-fuchsia-300',
    title: 'Chat em tempo real',
    description: 'Comente, reaja e ria junto sem pausar o vídeo de ninguém.',
  },
  {
    icon: Lock,
    color: 'bg-blue-500/20 text-blue-300',
    title: 'Salas privadas',
    description: 'Só entra quem tem o código da sala. Você controla quem participa.',
  },
  {
    icon: Smartphone,
    color: 'bg-emerald-500/20 text-emerald-300',
    title: 'Qualquer dispositivo',
    description: 'Do celular ao desktop, no navegador, sem instalar nada.',
  },
]

export default function Features() {
  return (
    <section id="recursos" className="py-20">
      <div className="container-party">
        <h2 className="font-display text-center text-3xl font-bold tracking-tight sm:text-4xl">
          Tudo para <span className="text-gradient">assistir junto</span>
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-center text-white/60">
          Uma experiência feita para transformar qualquer filme em um evento com quem você ama.
        </p>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, color, title, description }) => (
            <div
              key={title}
              className="glass-card p-6 transition hover:border-white/20 hover:bg-white/[0.07]"
            >
              <span className={`mb-5 flex h-11 w-11 items-center justify-center rounded-xl ${color}`}>
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/55">{description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}