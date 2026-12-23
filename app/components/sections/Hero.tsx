"use client"
import Link from "next/link"
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useChat } from "../../hooks/useChat"
import Robot from "../robot/Robot"

interface Props {
  headline: string
  intro: string
  starters: string[]
}

export default function Hero({ headline, intro, starters }: Props) {
  const { messages, loading, speaking, send, getAnalyser } = useChat()
  const [input, setInput] = useState("")
  const chat = useRef<HTMLDivElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const answer = messages.at(-1)?.content

  function ask(question: string) {
    log.current?.focus({ preventScroll: true })
    send(question)
  }
  const onAsk = useEffectEvent((event: Event) => {
    chat.current?.scrollIntoView({ block: "end" })
    ask((event as CustomEvent<string>).detail)
  })
  useEffect(() => {
    const listener = (event: Event) => onAsk(event)
    addEventListener("ask", listener)
    return () => removeEventListener("ask", listener)
  }, [])

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [messages])

  return (
    <section
      id="home"
      className="relative h-[calc(100svh-4rem)] max-h-[61.25rem] min-h-[620px] overflow-hidden stacked:h-auto stacked:max-h-none stacked:min-h-0"
    >
      <div className="calm absolute inset-x-0 bottom-0 -z-10 h-2/5 mask-t-from-0%" />
      <div className="absolute inset-0 stacked:relative stacked:h-[min(58svh,110vw)]">
        <Robot mode={speaking ? "talk" : loading && !answer ? "think" : "idle"} getAnalyser={getAnalyser} />
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-[clamp(28px,7vh,4.5rem)] stacked:static stacked:-mt-7">
        <div className="wrap flex items-end justify-between gap-12 *:pointer-events-auto max-lg:flex-col max-lg:items-stretch max-lg:gap-8">
          <div className="w-[min(26.875rem,34vw)] stacked:w-auto stacked:flex-1">
            <h1 className="mb-4.5 max-w-[5em] stacked:max-w-none">{headline}</h1>
            <p className="max-w-[29ch] text-dim">{intro}</p>
          </div>

          <div ref={chat} className="w-[min(21.25rem,27vw)] stacked:w-[min(400px,46%)] max-lg:w-full!">
            {/* The fade would hide the focus outline, so the outline goes on this wrapper */}
            <div className="rounded outline-offset-4 has-focus-visible:outline-2 has-focus-visible:outline-accent">
              <div
                ref={log}
                role="group"
                aria-label="Conversation with Eshu's digital twin"
                tabIndex={0}
                className={`max-h-[min(20rem,40svh)] min-h-16 space-y-3 overflow-y-auto pb-3 outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${messages.length > 0 ? "mask-t-from-[calc(100%-4rem)] mask-b-from-[calc(100%-0.75rem)] pt-16" : ""}`}
              >
                {messages.length === 0 && <p>I’m Eshu’s digital twin. Ask me how something was built.</p>}
                {messages.map(({ role, content }, i) => (
                  <p key={i} className={role === "user" ? "text-dim" : ""}>
                    <span className="sr-only">{role === "user" ? "You: " : "Twin: "}</span>
                    {content || "Thinking"}
                  </p>
                ))}
              </div>
            </div>
            <p role="status" className="sr-only">
              {loading ? "Thinking" : answer}
            </p>

            {messages.length === 0 &&
              starters.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => ask(question)}
                  className="mt-2 block w-full rounded-lg bg-panel px-3.5 py-2.5 text-left font-medium hover:bg-line"
                >
                  {question}
                </button>
              ))}

            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (!input.trim()) return
                send(input)
                setInput("")
              }}
              className="mt-2 flex rounded-lg bg-panel p-1.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-accent"
            >
              <input
                aria-label="Your question"
                placeholder="Ask anything"
                maxLength={500}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                className="min-w-0 flex-1 px-2.5 py-2 outline-none placeholder:text-dim"
              />
              <button
                disabled={!input.trim()}
                className="rounded-md bg-accent px-4 py-2 font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                Ask
              </button>
            </form>
            <p className="mt-2.5 text-sm text-dim">
              Chats may be logged for security.{" "}
              <Link href="/privacy" className="underline underline-offset-4">
                Privacy policy
              </Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
