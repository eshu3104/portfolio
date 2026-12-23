import * as T from "three"
import { createRobot, type Mode } from "./createRobot"

const MIN_FPS = 28 // just under the 30 fps cap some phones use to save power

export interface RobotState {
  mode: Mode
  getAnalyser: () => AnalyserNode | null
}

// Draws the robot inside `host` until the returned function is called.
// Throws when there is no graphics card to draw with; calls `giveUp` when it can't keep up or the card resets.
export function runRobot(host: HTMLElement, dark: boolean, state: { current: RobotState }, giveUp: () => void) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: true })
  const gl = renderer.getContext()
  const info = gl.getExtension("WEBGL_debug_renderer_info")
  if (/swiftshader|llvmpipe|basic render/i.test(gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER))) {
    renderer.dispose()
    throw new Error("No graphics card")
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMappingExposure = 1.15
  const canvas = renderer.domElement
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(20, 1, 0.1, 10)
  const robot = createRobot(renderer, scene, dark)

  // Same breakpoint as the stacked hero in Hero.tsx
  const stacked = matchMedia("(max-width: 1280px), (max-aspect-ratio: 5/4)")
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    // Beside the text, the robot stays inside the gap between the columns. Robot.tsx sizes the picture the same way.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const size = stacked.matches ? h : Math.min(h, 51.125 * rem, innerWidth * 0.61)
    camera.position.set(0, 0.075, stacked.matches ? Math.max(1.35, 1.18 / camera.aspect) : (1.75 * h) / size)
    camera.lookAt(0, stacked.matches ? 0.1 : 0.085, 0)
    camera.setViewOffset(w, h, 0, (size - h) / 2, w, h) // stands on the bottom edge
  }

  const look = { x: 0, y: 0 }
  const onPointer = (e: PointerEvent) => {
    look.x = (e.clientX / innerWidth) * 2 - 1
    look.y = (e.clientY / innerHeight) * 2 - 1
  }

  const bins = new Uint8Array(128)
  // Low notes in the middle of the visor, high notes at both ends
  const level = (u: number) => {
    const at = 1 + Math.abs(u * 2 - 1) * 26
    const i = Math.floor(at)
    return ((bins[i] + (bins[i + 1] - bins[i]) * (at - i)) / 255) ** 1.4
  }

  let last = performance.now()
  let since = last + 1000 // the first second is shared with everything else that is loading
  let frames = 0
  let lowered = false
  const restart = (now: number) => {
    since = Math.max(since, now)
    frames = 0
  }
  // Checks the speed every two seconds. True once the robot is too slow even at low resolution.
  const tooSlow = (now: number) => {
    if (now - last > 1000) restart(now) // the tab was in the background
    last = now
    if (now >= since) frames++
    if (now - since < 2000) return false
    const slow = (frames * 1000) / (now - since) < MIN_FPS
    since = now
    frames = 0
    if (slow && !lowered) {
      lowered = true
      renderer.setPixelRatio(1)
      return false
    }
    return slow
  }

  const start = performance.now()
  const frame = (now: number) => {
    if (tooSlow(now)) return queueMicrotask(giveUp) // three asks for the next frame after this returns
    const t = now / 1000
    const mode = state.current.mode === "idle" && now - start < 2600 ? "hi" : state.current.mode
    if (mode === "talk") state.current.getAnalyser()?.getByteFrequencyData(bins)
    robot.update(t, { mode, look, level })
    const { rotation } = robot.head
    rotation.y += (look.x * 0.32 - rotation.y) * 0.06
    rotation.x += (look.y * 0.1 + (mode === "talk" ? Math.sin(t * 3.6) * 0.02 : 0) - rotation.x) * 0.08
    robot.root.rotation.y += (look.x * 0.06 - robot.root.rotation.y) * 0.04
    renderer.render(scene, camera)
  }

  host.append(canvas)
  resize()
  frame(start)
  const sizes = new ResizeObserver(resize)
  sizes.observe(host)
  const visible = new IntersectionObserver(([entry]) => {
    restart(performance.now())
    renderer.setAnimationLoop(entry.isIntersecting ? frame : null)
  })
  visible.observe(host)
  addEventListener("pointermove", onPointer)
  canvas.addEventListener("webglcontextlost", giveUp)

  return () => {
    removeEventListener("pointermove", onPointer)
    canvas.removeEventListener("webglcontextlost", giveUp)
    visible.disconnect()
    sizes.disconnect()
    renderer.setAnimationLoop(null)
    renderer.dispose()
    renderer.forceContextLoss() // frees the model, textures and shaders together
    canvas.remove()
  }
}
