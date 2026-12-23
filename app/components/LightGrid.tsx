"use client"
import { useEffect, useRef } from "react"

const CELL = 22 // px between lights
const REACH = 9 // how far the cursor's glow spreads, in lights
const FADE = 350 // ms for a light to lose about two thirds of its brightness

// Square lights like the robot's visor, which light up around the cursor and fade behind it.
// The canvas has one pixel per light. A sheet in the page colour, with square holes in it, turns them into a grid.
export default function LightGrid() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let image = ctx.createImageData(1, 1)
    let lights = new Float32Array(1)
    let cursor: { x: number; y: number } | null = null
    let frame = 0
    let last = 0

    function draw(now: number) {
      const { width } = image
      const fade = Math.exp((last - now) / FADE)
      const shade = document.documentElement.classList.contains("dark") ? 255 : 0
      last = now
      let lit = false
      for (let i = 0; i < lights.length; i++) {
        let light = lights[i] * fade
        if (cursor) {
          const distance = Math.hypot((i % width) + 0.5 - cursor.x, Math.floor(i / width) + 0.5 - cursor.y)
          light = Math.max(light, (1 - Math.min(distance / REACH, 1)) ** 2)
        }
        if (light < 0.01) light = 0
        else lit = true
        lights[i] = light
        image.data.fill(shade, i * 4, i * 4 + 3)
        image.data[i * 4 + 3] = light * 140
      }
      cursor = null
      ctx!.putImageData(image, 0, 0)
      frame = lit ? requestAnimationFrame(draw) : 0 // nothing runs once every light is out
    }

    function onPointer(event: PointerEvent) {
      if (event.pointerType === "touch") return
      const box = canvas!.getBoundingClientRect()
      cursor = { x: (event.clientX - box.left) / CELL, y: (event.clientY - box.top) / CELL }
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(draw)
    }

    const sizes = new ResizeObserver(() => {
      canvas.width = Math.ceil(canvas.clientWidth / CELL)
      canvas.height = Math.ceil(canvas.clientHeight / CELL)
      image = ctx.createImageData(canvas.width, canvas.height)
      lights = new Float32Array(canvas.width * canvas.height)
    })
    sizes.observe(canvas)
    addEventListener("pointermove", onPointer)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener("pointermove", onPointer)
      sizes.disconnect()
    }
  }, [])

  return (
    <div aria-hidden className="fixed inset-0 -z-10 bg-ink/7">
      <canvas ref={ref} className="absolute inset-0 size-full" />
      <div className="light-sheet absolute inset-0" />
    </div>
  )
}
