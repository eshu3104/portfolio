"use client"
import { useState } from "react"
import { useVoice } from "./useVoice"

export interface Message {
  role: "user" | "assistant"
  content: string
}

// Cuts text that is ready to be spoken: whole sentences, or about 10 words when a sentence runs long.
export function cutSpeech(text: string): { ready: string[]; rest: string } {
  const ready: string[] = []
  let rest = text
  while (true) {
    const end = rest.search(/[.!?]\s/)
    if (end === -1 && rest.trim().split(/\s+/).length < 10) return { ready, rest }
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

  const setAnswer = (content: string) => setMessages((all) => [...all.slice(0, -1), { role: "assistant", content }])

  async function send(question: string) {
    if (!question.trim() || loading) return
    voice.stop()
    voice.unlock()
    setMessages((all) => [...all, { role: "user", content: question }, { role: "assistant", content: "" }])
    setLoading(true)

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      })
      if (!res.ok || !res.body) return setAnswer(await res.text())

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let answer = ""
      let unspoken = ""
      while (true) {
        const { done, value } = await reader.read()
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
      console.error("Chat error:", err)
      setAnswer("Something went wrong. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return { messages, loading, speaking, send, getAnalyser: voice.getAnalyser }
}
