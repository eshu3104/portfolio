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
| Deploy | Vercel, Vercel Web Analytics |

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

Edit `app/data/resume.tex` on `main`, then run the **Update résumé** GitHub Action ([`sync-resume.yml`](.github/workflows/sync-resume.yml)) by hand. It never changes the live site by itself:

1. Claude reads the résumé into `app/data/experiences.json`, starting from the current file so unchanged entries stay the same. Numbers that were lost or left over show as warnings on the run's page.
2. Claude redrafts the short copy in `app/data/site.json`, but only for entries that changed.
3. Both files go to the `resume-update` branch, and the run's page links to a new pull request. Running the action again replaces that branch, including edits made there.
4. Merging the pull request deploys the site. The **Update chatbot** action ([`update-chatbot.yml`](.github/workflows/update-chatbot.yml)) then loads the same data into Supabase for the chat.

To do the same on your machine, run `npm run sync-resume` and commit the two files. `npm run update-chatbot` changes the live chatbot.

GitHub secrets: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

### Site copy

The short summaries and number rows live in `app/data/site.json`. Each block names the résumé entries it covers in `match`. You can edit the wording by hand: it stays until that entry changes in the résumé. The intro and suggested questions can change whenever a job does. The headline, page title and search description never change.

| In the résumé | In the copy |
|---|---|
| Changed entry | Redrafted from the current wording |
| New job | New block under work, or under leadership if it isn't technical |
| New project | New small card. Move its block from `moreProjects` to `projects` to feature it |
| Removed entry | Copy removed |
| Renamed entry | Kept if the new name still contains `match`. Otherwise it counts as removed and new, so update `match` when you rename a featured project |

An entry with no copy still appears, using its résumé text. A test fails if a number in the copy isn't in `resume.tex`.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the tests (build first, so the page content is checked too) |
| `npm run sync-resume` | Update the résumé data and site copy from LaTeX |
| `npm run update-chatbot` | Load the résumé data into the live chatbot |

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
scripts/               # résumé sync, chatbot update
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
