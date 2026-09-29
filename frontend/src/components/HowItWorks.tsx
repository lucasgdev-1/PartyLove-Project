import { Plus, Share2, Play } from 'lucide-react'

const steps = [
  {
    icon: Plus,
    step: '01',
    title: 'Crie sua sala',
    description: 'Aperte em "Criar sala", dê um nome e escolha a privacidade.',
  },
  {
    icon: Share2,
    step: '02',
    title: 'Compartilhe o código',
    description: 'Envie o código de acesso para seus amigos entrarem.',
  },
  {
    icon: Play,
    step: '03',
    title: 'Aperte o play',
    description: 'Todo mundo assiste junto, em sincronia, com chat ao vivo.',
  },
]

export default function HowItWorks() {
  return (
    <section id="como-funciona" className="py-20">
      <div className="container-party">
        <h2 className="font-display text-center text-3xl font-bold tracking-tight sm:text-4xl">
          Como <span className="text-gradient">funciona</span>
        </h2>

        <div className="relative mt-14 grid grid-cols-1 gap-8 md:grid-cols-3">
          {steps.map(({ icon: Icon, step, title, description }, index) => (
            <div key={step} className="relative text-center">
              {index > 0 && (
                <div className="absolute left-[-2.5rem] top-10 hidden h-px w-[5rem] bg-gradient-to-r from-transparent via-white/20 to-transparent md:block" />
              )}
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-party-gradient shadow-lg shadow-fuchsia-500/25">
                <Icon className="h-8 w-8 text-white" />
              </div>
              <span className="mt-5 inline-block font-display text-sm font-semibold text-fuchsia-400">
                {step}
              </span>
              <h3 className="mt-1 font-semibold">{title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-white/55">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}