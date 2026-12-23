# Portfolio — Eshu Belgotra

My personal portfolio, built around a **3D robot** ("digital twin") that answers questions about my background and says the answers out loud, with its LED visor moving to the voice.

🌐 **Live:** [eshu.earth](https://eshu.earth)

---

## What makes it interesting

This isn't a static portfolio. Ask the robot a question and it:

1. Embeds your question and runs a **vector similarity search** over my résumé (RAG).
2. Streams a grounded answer back token-by-token from an LLM.
3. Converts each sentence to speech as it arrives and plays it through a **WebAudio queue**.
4. Draws the voice on the robot's **LED visor**, using live frequencies from the WebAudio analyser.

The rest is one page of real results from my résumé, with the full text one click away.

## Features

- **RAG-powered chat:** answers come from my résumé through semantic search.
- **Real-time speech** that drives the visor.
- **A robot built in code:** no model file to download. Devices that can't run 3D smoothly get a picture instead.
- **Automated résumé pipeline:** LaTeX to structured JSON and vector embeddings, in one command.
- **Dark and light themes**, keyboard and screen reader support, reduced motion.
- **Contact form** with email delivery, and rate limits on every AI and email endpoint.

## Tech stack

| Area | Tools |
|------|-------|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS v4 |
| 3D | three.js |
| AI / RAG | OpenAI (embeddings + `gpt-6-luna` chat) and Google Cloud Text-to-Speech, Supabase pgvector |
| Résumé sync | Anthropic Claude (LaTeX → JSON parsing) |
| Infra | Supabase (Postgres + vector search), Upstash Redis (rate limiting), Resend (email) |
| Deploy | Vercel |

## Architecture

```
                       ┌─────────────────────────────────────────────┐
   Browser             │                   Next.js                    │
 ┌─────────┐           │  ┌──────────────┐                            │
 │  Chat   │──question─┼─▶│ /api/chat    │─embed─▶ OpenAI             │
 │  input  │           │  │              │─search▶ Supabase pgvector  │
 │         │◀──stream──┼──│              │◀─chat── gpt-6-luna         │
 └────┬────┘           │  └──────────────┘                            │
      │ sentence        │  ┌──────────────┐                            │
      └────────────────┼─▶│ /api/tts     │─speech▶ Google Chirp 3 HD  │
                       │  └──────┬───────┘                            │
 ┌─────────┐           │         │ PCM audio                          │
 │ Robot   │◀─levels───┼─ WebAudio queue ◀──────┘                     │
 │ visor   │           │                                              │
 └─────────┘           └─────────────────────────────────────────────┘
```

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

Create a `.env.local` in the project root:

```bash
# AI
OPENAI_API_KEY=            # embeddings and chat
GOOGLE_TTS_API_KEY=        # speech; restrict it to the Cloud Text-to-Speech API
ANTHROPIC_API_KEY=         # résumé sync only (LaTeX → JSON)

# Supabase (vector search + chat logs)
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY= # service role — bypasses RLS, server-side only

# Upstash Redis (rate limiting)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Resend (contact form email)
RESEND_API_KEY=
```

> Supabase needs the `pgvector` extension, an `embeddings` table, a `logs` table, and a `match_embeddings` RPC for similarity search.

## Updating résumé content

Content for both the visible site **and** the robot's knowledge comes from one place: `app/data/resume.tex`.

```bash
npm run sync-resume   # loads .env.local
```

This single command:

1. Reads `app/data/resume.tex`.
2. Uses Claude to parse it into structured JSON.
3. Writes `app/data/experiences.json` (rendered by the page).
4. Chunks + embeds the content and upserts it into Supabase (powers the chat).

Because both the visible content **and** the robot's knowledge derive from this one file, the résumé details on the page and the chatbot's answers stay in sync. The short site copy below is the exception.

### Site copy

The short summaries and number rows live in `app/data/site.json`, edited by hand. Each block names the résumé entries it covers in `match`. An entry with no copy still appears, using its résumé text. A test fails if a number in the copy isn't in `resume.tex`.

### Continuous deployment of résumé data

The same pipeline runs in CI as the **Sync Resume to RAG** GitHub Action ([`.github/workflows/sync-resume.yml`](.github/workflows/sync-resume.yml)), so a résumé update can ship without touching a local machine:

- **Trigger:** `workflow_dispatch` (manual, one-click from the Actions tab) — chosen over push/schedule so embeddings are only regenerated (and OpenAI/Anthropic credits spent) deliberately.
- **Steps:** checkout → install → run `sync-resume.ts` → commit the regenerated `app/data/experiences.json` back to the repo.
- **Secrets** (configured in repo settings, never committed): `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

Pushing the committed JSON then triggers a Vercel redeploy, so the live site and the RAG index update from a single button press.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the tests (build first, so the page content is checked too) |
| `npm run sync-resume` | Regenerate résumé JSON + embeddings from LaTeX |

Pull requests run the type check, lint, build and tests ([`ci.yml`](.github/workflows/ci.yml)).

## Project structure

```
app/
├── api/               # chat (search + answer), tts (speech), contact (email)
├── components/
│   ├── sections/      # one file per section of the page
│   └── robot/         # the 3D robot, and the picture shown when 3D can't run
├── hooks/             # chat, voice and theme logic
├── data/              # resume.tex (source), experiences.json (generated), site.json (copy)
└── lib/               # types, content matching, AI model names
scripts/               # sync-resume.ts
tests/
```

To change an AI model, edit `app/lib/models.ts`, then the privacy page and this file.

## Design rules

- Colours are defined once at the top of `app/globals.css`. Use their names (`bg-panel`, `text-dim`), not raw values. The visor-shaped footer is the one exception, because it looks the same in both themes.
- Silver and grey only. The robot's visor is the one place with colour.
- Lead with the result, then how it was done. Plain words, no taglines above headings.
- Separate things with space and thin lines, not cards.
- Everything works without 3D, without motion, and with a keyboard.

---

© 2026 Eshu Belgotra
