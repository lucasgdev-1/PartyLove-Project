import { useMemo } from 'react'

interface Particle {
  left: string
  size: number
  duration: number
  delay: number
  opacity: number
  drift: number
}

export default function ParticlesBackground({ count = 45 }: { count?: number }) {
  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: count }, () => ({
        left: `${Math.random() * 100}%`,
        size: 2 + Math.random() * 3.5,
        duration: 9 + Math.random() * 16,
        delay: -Math.random() * 20,
        opacity: 0.15 + Math.random() * 0.4,
        drift: (Math.random() - 0.5) * 60,
      })),
    [count],
  )

  return (
    <>
      <style>{`
        .particles-bg {
          position: fixed;
          inset: 0;
          z-index: 0;
          overflow: hidden;
          pointer-events: none;
        }
        .particle {
          position: absolute;
          bottom: -10px;
          border-radius: 9999px;
          background: radial-gradient(
            circle,
            rgba(255,255,255,0.9),
            rgba(217,70,239,0.55) 55%,
            transparent 100%
          );
          box-shadow: 0 0 8px 1px rgba(217,70,239,0.3);
          animation: particle-rise linear infinite;
        }
        @keyframes particle-rise {
          0% {
            transform: translate(0, 0) scale(1);
            opacity: 0;
          }
          12% { opacity: var(--p-opacity); }
          88% { opacity: var(--p-opacity); }
          100% {
            transform: translate(var(--drift), -110vh) scale(0.55);
            opacity: 0;
          }
        }
      `}</style>
      <div className="particles-bg" aria-hidden="true">
        {particles.map((p, i) => (
          <span
            key={i}
            className="particle"
            style={{
              left: p.left,
              width: p.size,
              height: p.size,
              ['--drift' as any]: `${p.drift}px`,
              ['--p-opacity' as any]: p.opacity,
              animationDuration: `${p.duration}s`,
              animationDelay: `${p.delay}s`,
            }}
          />
        ))}
      </div>
    </>
  )
}