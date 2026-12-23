"use client"

// The hero listens for this event, sends the question and scrolls to the chat.
export default function AskButton({ question }: { question: string }) {
  return (
    <button
      type="button"
      onClick={() => dispatchEvent(new CustomEvent("ask", { detail: question }))}
      className="py-2 font-medium underline decoration-1 underline-offset-4"
    >
      Ask my twin about this
    </button>
  )
}
