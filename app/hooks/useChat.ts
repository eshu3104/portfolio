"use client"
import { useRef, useState } from "react"
import { useVoice } from "./useVoice"

export interface Message {
  role: "user" | "assistant"
  content: string
}

// Cuts text that is ready to be spoken, at the end of a sentence or at a comma once a piece is 40 characters long.
// Shorter pieces start sooner. Without either, it cuts just under the 300 characters /api/tts reads at once.
export function cutSpeech(text: string): { ready: string[]; rest: string } {
  const ready: string[] = []
  let rest = text
  while (true) {
    const end = rest.search(/[.!?]\s|(?<=.{40}),\s/)
    if (end === -1 && rest.length < 280) return { ready, rest }
    const cut = end === -1 ? rest.lastIndexOf(" ") : end + 1
    const line = rest.slice(0, cut).trim()
    rest = rest.slice(cut).trimStart()
    if (line) ready.push(line)
  }
}

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(false)
  const { voice, speaking } = useVoice()
  const current = useRef<AbortController | null>(null)

  const setAnswer = (content: string) => setMessages((all) => [...all.slice(0, -1), { role: "assistant", content }])

  async function send(question: string) {
    if (!question.trim()) return
    // A new question interrupts the last answer
    current.current?.abort()
    const request = new AbortController()
    current.current = request
    voice.stop()
    voice.unlock()
    setMessages((all) => [...all.filter((m) => m.content), { role: "user", content: question }, { role: "assistant", content: "" }])
    setLoading(true)

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history: messages.slice(-6) }),
        signal: request.signal,
      })
      if (!res.ok || !res.body) return setAnswer(await res.text())

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let answer = ""
      let unspoken = ""
      while (true) {
        const { done, value } = await reader.read()
        if (request.signal.aborted) return
        if (done) break
        const text = decoder.decode(value, { stream: true })
        answer += text
        setAnswer(answer)
        const { ready, rest } = cutSpeech(unspoken + text)
        unspoken = rest
        ready.forEach(voice.speak)
      }
      if (unspoken.trim()) voice.speak(unspoken.trim())
    } catch (err) {
      if (request.signal.aborted) return
      console.error("Chat error:", err)
      setAnswer("Something went wrong. Please try again.")
    } finally {
      if (current.current === request) setLoading(false)
    }
  }

  return { messages, loading, speaking, send, getAnalyser: voice.getAnalyser }
}
