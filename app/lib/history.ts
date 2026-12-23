import type { Message } from "../hooks/useChat"

// The last three questions and answers. They come from the visitor's browser, so check and trim them.
export function recentMessages(value: unknown): Message[] {
  if (!Array.isArray(value)) return []
  return value
    .slice(-6)
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content)
    .map(({ role, content }) => ({ role, content: content.slice(0, 1000) }))
}
