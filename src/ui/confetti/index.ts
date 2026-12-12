// A short burst of confetti from the top of the window, drawn on a throwaway canvas. No library:
// about 120 paper squares with gravity, drag and a wobble, gone after ~2.5 s.

const COLORS = ['#06675f', '#bdf3e8', '#f59e0b', '#38761d', '#f6b26b', '#ffffff']

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  angle: number
  spin: number
  wobble: number
}

/** Fires one burst. Does nothing when the user prefers reduced motion. */
export function confetti(count = 120) {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const canvas = document.createElement('canvas')
  canvas.className = 'confetti'
  canvas.setAttribute('aria-hidden', 'true')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth
  const h = window.innerHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  document.body.append(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas.remove()
  ctx.scale(dpr, dpr)

  // Two fans, from a third and two thirds across the top edge.
  const pieces: Piece[] = Array.from({ length: count }, (_, i) => {
    const fromX = i % 2 ? w / 3 : (2 * w) / 3
    const angle = (Math.random() - 0.5) * 1.6 - Math.PI / 2 // spread sideways, then falling into view
    const speed = 7 + Math.random() * 7
    return {
      x: fromX,
      y: -10,
      vx: Math.cos(angle) * speed,
      vy: -Math.sin(angle) * speed * 0.4,
      size: 5 + Math.random() * 6,
      color: COLORS[i % COLORS.length],
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.3,
      wobble: Math.random() * 10,
    }
  })

  const start = performance.now()
  const step = (now: number) => {
    const t = now - start
    ctx.clearRect(0, 0, w, h)
    for (const p of pieces) {
      p.vx *= 0.985
      p.vy = p.vy * 0.985 + 0.22
      p.wobble += 0.12
      p.x += p.vx + Math.sin(p.wobble) * 0.8
      p.y += p.vy
      p.angle += p.spin
      ctx.save()
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1800) / 700)
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      ctx.fillStyle = p.color
      // a paper square seen edge-on now and then
      ctx.fillRect(-p.size / 2, (-p.size / 2) * Math.abs(Math.cos(p.wobble)), p.size, p.size * Math.abs(Math.cos(p.wobble)))
      ctx.restore()
    }
    if (t < 2500) requestAnimationFrame(step)
    else canvas.remove()
  }
  requestAnimationFrame(step)
}
