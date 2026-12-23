"use client"
import { useState, type FormEvent } from "react"

const field = "mt-1.5 block w-full rounded-lg bg-panel px-3.5 py-3 font-normal"

export default function ContactForm() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setStatus("sending")
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      })
      if (!res.ok) throw new Error("Failed")
      form.reset()
      setStatus("sent")
    } catch {
      setStatus("error")
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 font-medium">
      <label>
        Name
        <input name="name" autoComplete="name" required className={field} />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required className={field} />
      </label>
      <label>
        Message
        <textarea name="message" rows={5} required className={`${field} resize-y`} />
      </label>
      <button
        disabled={status === "sending"}
        className="justify-self-start rounded-md bg-accent px-6 py-3 text-on-accent disabled:cursor-wait disabled:opacity-60"
      >
        {status === "sending" ? "Sending" : "Send message"}
      </button>
      <p role="status" className="min-h-7 font-normal">
        {status === "sent" && "Message sent. I’ll get back to you soon."}
        {status === "error" && "Your message didn’t send. Please try again, or email me."}
      </p>
    </form>
  )
}
