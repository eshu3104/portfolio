import assert from "node:assert/strict"
import test from "node:test"
import { NextRequest } from "next/server"

Object.assign(process.env, {
  UPSTASH_REDIS_REST_URL: "https://redis.test",
  UPSTASH_REDIS_REST_TOKEN: "test",
  RESEND_API_KEY: "test",
  GOOGLE_TTS_API_KEY: "test",
})

// Stand-ins for Redis, Google and Resend, so nothing leaves this computer
let spokenToday = 0
let emailWorks = true
let speechCalls = 0
globalThis.fetch = async (url, init) => {
  if (String(url).includes("redis.test")) {
    const commands: string[][] = JSON.parse(String(init?.body)) // sent in batches
    return Response.json(
      commands.map((c) => ({ result: c.join().includes("tts-daily") ? [++spokenToday, 1000] : [2, 60] })),
    )
  }
  if (String(url).includes("texttospeech")) {
    speechCalls++
    return Response.json({ audioContent: Buffer.from("RIFFdata1234pcm").toString("base64") })
  }
  return emailWorks
    ? Response.json({ id: "1" })
    : Response.json({ name: "validation_error", message: "API key is invalid" }, { status: 401 })
}

const post = (body: object) =>
  new NextRequest("http://localhost/", { method: "POST", body: JSON.stringify(body) })

test("the voice stops for everyone after 1,000 sentences in a day", async () => {
  const { POST } = await import("../app/api/tts/route")
  spokenToday = 999
  assert.equal((await POST(post({ text: "Hi." }))).status, 200)
  assert.equal((await POST(post({ text: "Hi." }))).status, 429)
  assert.equal(speechCalls, 1)
})

test("the contact form only reports success when the email was accepted", async () => {
  const { POST } = await import("../app/api/contact/route")
  const message = { name: "A", email: "a@example.com", message: "Hi" }
  assert.equal((await POST(post(message))).status, 200)
  emailWorks = false
  assert.equal((await POST(post(message))).status, 500)
})
