"use client"
import { useEffect, useRef, useState } from "react"
import { useDark } from "../../hooks/useDark"
import type { RobotState } from "./runRobot"

// A picture of the robot, replaced by the 3D version on devices that can run it.
export default function Robot({ mode, getAnalyser }: RobotState) {
  const dark = useDark()
  const host = useRef<HTMLDivElement>(null)
  const state = useRef<RobotState>({ mode, getAnalyser })
  const pictureOnly = useRef(false)
  const [live, setLive] = useState(false)

  useEffect(() => {
    state.current = { mode, getAnalyser }
  }, [mode, getAnalyser])

  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
    if (pictureOnly.current || connection?.saveData || matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let left = false
    let stop = () => {}
    const load = async () => {
      try {
        const { runRobot } = await import("./runRobot")
        if (left || !host.current) return
        stop = runRobot(host.current, dark, state, () => {
          pictureOnly.current = true
          stop()
          setLive(false)
        })
        setLive(true)
      } catch {
        pictureOnly.current = true // no 3D graphics here
      }
    }
    // The picture and the rest of the page come first
    if (document.readyState === "complete") load()
    else addEventListener("load", load, { once: true })

    return () => {
      left = true
      removeEventListener("load", load)
      stop()
      setLive(false)
    }
  }, [dark])

  return (
    <div role="img" aria-label="Eshu's digital twin, a silver robot with a lit visor" className="absolute inset-0 mask-b-from-86% mask-b-to-99%">
      <div
        className={`absolute inset-0 bg-[url(/robot-light.webp)] bg-[length:auto_min(100%,51.125rem,61vw)] bg-bottom bg-no-repeat transition-opacity duration-500 dark:bg-[url(/robot-dark.webp)] stacked:scale-130 stacked:bg-contain ${live ? "opacity-0" : ""}`}
      />
      <div ref={host} className="absolute inset-0" />
    </div>
  )
}
