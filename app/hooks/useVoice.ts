"use client"
import { useEffect, useState } from "react"

// Raw PCM from /api/tts (Int16, 24 kHz, mono)
function decodePCM(ctx: AudioContext, bytes: ArrayBuffer): AudioBuffer {
  const pcm = new Int16Array(bytes)
  const buffer = ctx.createBuffer(1, pcm.length, 24000)
  const channel = buffer.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768
  return buffer
}

// Fetches one line at a time and plays them in order.
function createVoice(onPlaying: (playing: boolean) => void) {
  let ctx: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let source: AudioBufferSourceNode | null = null
  let lines: string[] = []
  let clips: AudioBuffer[] = []
  let fetching = false
  let run = 0 // stop() bumps this, so work from an earlier answer knows to quit

  function playNext() {
    const clip = clips.shift()
    source = null
    if (!ctx || !analyser || !clip) return onPlaying(false)
    source = ctx.createBufferSource()
    source.buffer = clip
    source.connect(analyser)
    source.onended = playNext
    source.start()
    onPlaying(true)
  }

  async function fetchLines() {
    if (fetching || !ctx) return
    const audio = ctx
    const mine = run
    fetching = true
    while (lines.length > 0) {
      const text = lines.shift()
      try {
        await audio.resume()
        if (mine !== run) return
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        })
        const bytes = res.ok ? await res.arrayBuffer() : null
        if (mine !== run) return
        if (bytes) {
          clips.push(decodePCM(audio, bytes))
          if (!source) playNext()
        }
      } catch (err) {
        console.error("TTS error:", err)
        if (mine !== run) return
      }
    }
    fetching = false
  }

  function stop() {
    run++
    lines = []
    clips = []
    fetching = false
    if (source) {
      source.onended = null
      source.stop()
      source = null
    }
    onPlaying(false)
  }

  return {
    // Browsers only allow audio that starts from a click or key press
    unlock() {
      if (ctx) return
      ctx = new AudioContext()
      analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.connect(ctx.destination)
    },
    speak(text: string) {
      lines.push(text)
      fetchLines()
    },
    stop,
    close() {
      stop()
      ctx?.close()
      ctx = analyser = null
    },
    getAnalyser: () => analyser,
  }
}

export function useVoice() {
  const [speaking, setSpeaking] = useState(false)
  const [voice] = useState(() => createVoice(setSpeaking))
  useEffect(() => () => voice.close(), [voice])
  return { voice, speaking }
}
