// scripts/update-chatbot.ts
//
// Usage:
//   npm run update-chatbot
//
// Loads app/data/experiences.json into Supabase, which the chat searches. This changes the live
// chatbot, so in CI it only runs once a résumé update is merged.
//
// Required env vars (put in .env.local for local runs, GitHub Secrets for CI):
//   OPENAI_API_KEY
//   NEXT_PUBLIC_SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY   ← must be service role, not anon key

import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { resume } from "../app/lib/content";
import { EMBEDDING_MODEL } from "../app/lib/models";
import type { ResumeData } from "../app/lib/types";

const openai    = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const supabase  = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!  // service role bypasses RLS
);

// ── types ─────────────────────────────────────────────────────────────────────

interface Chunk {
  id:       number;
  content:  string;
  metadata: Record<string, unknown>;
}

interface Row extends Chunk {
  embedding: number[];
}

// ── step 1: build embeddable chunks ───────────────────────────────────────────

function buildChunks(data: ResumeData): Chunk[] {
  const chunks: Chunk[] = [];
  let id = 1;

  const push = (content: string, metadata: Record<string, unknown>) => {
    chunks.push({ id: id++, content, metadata });
  };

  // contact
  push(
    `Name: ${data.name}. ` +
    `Email: ${data.contact.email}. ` +
    `Location: ${data.contact.location}. ` +
    `LinkedIn: ${data.contact.linkedin}. ` +
    `GitHub: ${data.contact.github}. ` +
    `Website: ${data.contact.website}.`,
    { type: "contact" }
  );

  // education
  for (const edu of data.education ?? []) {
    push(
      `Education: ${edu.degree} at ${edu.school} (${edu.date}). ` +
      (edu.gpa        ? `GPA: ${edu.gpa}. `                         : "") +
      (edu.coursework ? `Coursework: ${edu.coursework.join(", ")}.` : "") +
      (edu.highlights ? ` ${edu.highlights.join(" ")}`              : ""),
      { type: "education", school: edu.school, id: edu.id }
    );
  }

  // work experience
  for (const exp of data.experience ?? []) {
    push(
      `Work experience: ${exp.title} at ${exp.subtitle} (${exp.date}, ${exp.location}). ` +
      `Tags: ${exp.tags?.join(", ")}. ` +
      exp.highlights?.join(" "),
      { type: "experience", company: exp.subtitle, title: exp.title, id: exp.id, technical: exp.technical }
    );
  }

  // research
  for (const res of data.research ?? []) {
    push(
      `Research: ${res.title} at ${res.subtitle} (${res.date}). ${res.description}` +
      (res.supervisor ? ` Supervisor: ${res.supervisor}.` : ""),
      { type: "research", lab: res.subtitle, id: res.id }
    );
  }

  // projects
  for (const proj of data.projects ?? []) {
    push(
      `Project: ${proj.title}` +
      (proj.event ? ` — ${proj.event}` : "") +
      (proj.award ? ` (${proj.award})` : "") +
      ` (${proj.date}). ` +
      `${proj.description} ` +
      `Tags: ${proj.tags?.join(", ")}. ` +
      (proj.highlights ? proj.highlights.join(" ") : ""),
      { type: "project", id: proj.id, award: proj.award ?? null, url: proj.url ?? null }
    );
  }

  // skills
  push(
    "Skills — " + (data.skills ?? []).map((s) => `${s.category}: ${s.items.join(", ")}.`).join(" "),
    { type: "skills" }
  );

  // volunteering
  for (const vol of data.volunteering ?? []) {
    push(
      `Volunteering: ${vol.role} at ${vol.organization} (${vol.date}). ` +
      vol.highlights?.join(" "),
      { type: "volunteering", id: vol.id }
    );
  }

  // awards
  const awardText = (data.awards ?? [])
    .map((a) => `${a.name} (${a.issuer}, ${a.date})`)
    .join("; ");
  push(`Awards: ${awardText}.`, { type: "awards" });

  // certifications
  const certText = (data.certifications ?? [])
    .map((c) => `${c.name} — ${c.issuer} (${c.issued})`)
    .join("; ");
  push(`Certifications: ${certText}.`, { type: "certifications" });

  // any other résumé sections
  for (const sec of data.otherSections ?? []) {
    for (const item of sec.items) {
      push(
        `${sec.title}: ${item.title}` +
        (item.subtitle ? ` at ${item.subtitle}` : "") +
        (item.date     ? ` (${item.date})`      : "") +
        `. ${item.highlights.join(" ")}`,
        { type: sec.id, id: item.id, url: item.url }
      );
    }
  }

  return chunks;
}

// ── step 2: embed all chunks ──────────────────────────────────────────────────

async function embedChunks(chunks: Chunk[]): Promise<Row[]> {
  const rows: Row[] = [];
  const batchSize = 10;

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize);

    const { data } = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch.map(c => c.content),
    });

    for (let j = 0; j < batch.length; j++) {
      rows.push({ ...batch[j], embedding: data[j].embedding });
    }

    process.stdout.write(`   ${Math.min(i + batchSize, chunks.length)}/${chunks.length} embedded\r`);
  }

  console.log();
  return rows;
}

// ── step 3: upsert rows, then prune leftovers ───────────────────────────────

async function replaceAllRows(rows: Row[]) {
  const { error: upsertError } = await supabase
    .from("embeddings")
    .upsert(rows);

  if (upsertError) throw new Error(`Upsert failed: ${upsertError.message}`);

  // chunk ids are 1..n, so anything above n is stale
  const { error: deleteError } = await supabase
    .from("embeddings")
    .delete()
    .gt("id", rows.length);

  if (deleteError) throw new Error(`Delete failed: ${deleteError.message}`);
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\n🧩  Building chunks...");
  const chunks = buildChunks(resume);
  console.log(`    ${chunks.length} chunks`);

  console.log("\n🔢  Embedding...");
  const rows = await embedChunks(chunks);

  console.log("\n⬆️   Upserting to Supabase...");
  await replaceAllRows(rows);
  console.log(`    ${rows.length} rows written`);

  console.log("\n✅  Done.\n");
}

main().catch((err) => {
  console.error("\n❌", err.message);
  process.exit(1);
});
