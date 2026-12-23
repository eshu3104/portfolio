import { NextRequest } from "next/server"
import { Ratelimit } from "@upstash/ratelimit"
import { Redis } from "@upstash/redis"
import { SPEECH_VOICE } from "../../lib/models"

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(60, "60 s"),
  prefix: "ratelimit:tts",
})

// Shared by all visitors, so no one can run up the Google bill
const dailyLimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.fixedWindow(1000, "1 d"),
  prefix: "ratelimit:tts-daily",
})

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "anonymous"
  const { success } = await ratelimit.limit(ip)

  if (!success) {
    return new Response("Too many requests. Please slow down!", {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    })
  }

  const { text } = await req.json()

  if (!text || typeof text !== "string" || text.trim().length === 0) {
    return new Response("Missing text", { status: 400 })
  }

  if (!(await dailyLimit.limit("everyone")).success) {
    return new Response("Voice is off until tomorrow.", { status: 429 })
  }

  // Client sends one sentence at a time; cap bounds cost
  const input = text.slice(0, 300)

  const speech = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.GOOGLE_TTS_API_KEY! },
    body: JSON.stringify({
      input: { text: input },
      voice: { languageCode: "en-US", name: SPEECH_VOICE },
      audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: 24000 },
    }),
  })
  if (!speech.ok) {
    console.error("TTS error:", speech.status, await speech.text())
    return new Response("Speech failed", { status: 502 })
  }

  // The player wants raw samples (Int16, 24 kHz, mono), so drop the WAV header
  const wav = Buffer.from((await speech.json()).audioContent, "base64")
  return new Response(wav.subarray(wav.indexOf("data") + 8), {
    headers: { "Content-Type": "audio/pcm", "Cache-Control": "no-store" },
  })
}
