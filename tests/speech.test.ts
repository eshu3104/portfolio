import assert from "node:assert/strict"
import test from "node:test"
import { cutSpeech } from "../app/hooks/useChat"

test("speech is cut into sentences without losing words", () => {
  assert.deepEqual(cutSpeech("Hi there. How are you? I am"), { ready: ["Hi there.", "How are you?"], rest: "I am" })
  assert.deepEqual(cutSpeech("It cost $0.21"), { ready: [], rest: "It cost $0.21" })
  assert.deepEqual(cutSpeech("one two three four five six seven eight nine te"), {
    ready: ["one two three four five six seven eight nine"],
    rest: "te",
  })
})
