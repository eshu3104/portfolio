import assert from "node:assert/strict"
import test from "node:test"
import { cutSpeech } from "../app/hooks/useChat"

test("speech is cut into sentences without losing words", () => {
  assert.deepEqual(cutSpeech("Hi there. How are you? I am"), { ready: ["Hi there.", "How are you?"], rest: "I am" })
  assert.deepEqual(cutSpeech("It cost $0.21"), { ready: [], rest: "It cost $0.21" })
  assert.deepEqual(cutSpeech("Eshu knows Python, SQL, and React, plus a few more tools, which he uses"), {
    ready: ["Eshu knows Python, SQL, and React, plus a few more tools,"],
    rest: "which he uses",
  })
  // /api/tts reads 300 characters at most, so a longer sentence is cut between words
  const long = "word ".repeat(56) + "wo"
  assert.deepEqual(cutSpeech(long), { ready: ["word ".repeat(56).trim()], rest: "wo" })
})
