import { useEffect, useRef } from 'react'

const stateStyles = {
  ready: [1, .035, .24], speaking: [1.1, .105, .8], listening: [1.03, .04, .48],
  thinking: [.92, .025, .95], connecting: [.91, .02, 1.3], reconnecting: [.9, .045, .75],
  paused: [.84, .005, .04], interrupted: [1, .024, .3], error: [.84, .018, .08],
  completed: [.95, .013, .08],
}

export default function NovaCore({ state, level, meter }) {
  const canvas = useRef(null)
  const interaction = useRef(state)
  useEffect(() => { interaction.current = state }, [state])

  useEffect(() => {
    const element = canvas.current
    const context = element.getContext('2d')
    if (!context) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let drawnAt = -100
    let width = 0
    let height = 0
    let scale = 1
    let tint = '#b65d38'
    let needsPaint = true
    let lastState
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width
      height = entry.contentRect.height
      const dpr = Math.min(devicePixelRatio || 1, 2)
      element.width = Math.round(width * dpr)
      element.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      needsPaint = true
    })
    resize.observe(element)
    const theme = new MutationObserver(() => { tint = getComputedStyle(element).color; needsPaint = true })
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    tint = getComputedStyle(element).color

    function draw(time) {
      frame = requestAnimationFrame(draw)
      if (document.hidden || time - drawnAt < 32 || !width || !height) return
      drawnAt = time
      const status = interaction.current
      const [target, deformation, speed] = stateStyles[status] || stateStyles.ready
      const input = status === 'listening' ? level.current : 0
      if (meter.current) meter.current.style.setProperty('--live-level', String(input))
      if (motion.matches && !needsPaint && lastState === status) return
      lastState = status
      needsPaint = false
      const activity = motion.matches ? 0 : input
      const phase = motion.matches ? 0 : time / 1700
      scale = motion.matches ? target : scale + (target + activity * .24 - scale) * .11
      context.clearRect(0, 0, width, height)
      const size = Math.min(width, height) * .31
      context.save()
      context.translate(width / 2, height / 2)
      context.strokeStyle = tint
      context.fillStyle = tint
      context.lineWidth = 1
      context.globalAlpha = .16
      for (let ring = 0; ring < 3; ring++) {
        context.beginPath()
        context.ellipse(0, 0, size * (1.3 + ring * .13), size * (.97 + ring * .14), .38 - ring * .38, 0, Math.PI * 2)
        context.stroke()
      }

      for (let layer = 0; layer < 13; layer++) {
        const radius = size * (.47 + layer * .043) * scale
        context.globalAlpha = .12 + layer * .025
        context.beginPath()
        for (let index = 0; index <= 144; index++) {
          const angle = index * Math.PI * 2 / 144
          const wave = Math.sin(3 * angle + 1.6 * phase * speed + layer * .24)
            + .53 * Math.sin(7 * angle - phase * speed + layer * .22)
          const r = radius * (1 + wave * (deformation + activity * .13))
          context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r)
        }
        context.closePath()
        context.stroke()
      }
      context.globalAlpha = .68
      for (let index = 0; index < 44; index++) {
        const angle = index * Math.PI * 2 / 44 + phase * speed * (index % 2 ? .12 : -.21)
        const r = size * (1.13 + (index % 7) * .075)
        context.beginPath()
        context.arc(Math.cos(angle) * r, Math.sin(angle) * r * .82, index % 6 === 0 ? 2 : .95, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = .85
      context.lineWidth = Math.max(1.25, size * .017)
      context.rotate(-.12)
      context.beginPath()
      context.moveTo(-size * .19, size * .11)
      context.lineTo(-size * .055, -size * .11)
      context.lineTo(size * .07, size * .11)
      context.lineTo(size * .20, -size * .11)
      context.stroke()
      context.restore()
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      theme.disconnect()
    }
  }, [level, meter])

  return <canvas className="nova-live-core" aria-hidden="true" ref={canvas} />
}
