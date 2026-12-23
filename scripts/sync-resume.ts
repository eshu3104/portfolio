// scripts/sync-resume.ts
//
// Usage:
//   npm run sync-resume
//
// Required env vars (put in .env.local for local runs, GitHub Secrets for CI):
//   ANTHROPIC_API_KEY
//   OPENAI_API_KEY
//   NEXT_PUBLIC_SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY   ← must be service role, not anon key

import fs from "fs";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { EMBEDDING_MODEL, RESUME_MODEL } from "../app/lib/models";
import type { ResumeData } from "../app/lib/types";

// ── clients ───────────────────────────────────────────────────────────────────

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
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

// ── step 1: read the latex ────────────────────────────────────────────────────

function readLatex(texPath: string): string {
  if (!fs.existsSync(texPath)) {
    console.error(`\n❌ File not found: ${texPath}\n`);
    process.exit(1);
  }
  return fs.readFileSync(texPath, "utf-8");
}

// ── step 2: ask claude to parse it into your existing json shape ──────────────

// Structured-output schema. Every key is required (absent → null) and objects
// set additionalProperties: false — optional keys blow up the compiled grammar.
const str      = { type: "string" } as const;
const strs     = { type: "array", items: str } as const;
const nullable = { type: ["string", "null"] } as const;
const nullStrs = { type: ["array", "null"], items: str } as const;

const obj = <P extends Record<string, object>>(properties: P) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
} as const);

const list = <T extends object>(items: T) => ({ type: "array", items } as const);

const sections = {
  name: str,
  contact: obj({ email: str, phone: nullable, location: str, linkedin: str, github: str, website: nullable }),
  education: list(obj({
    id: str, school: str, degree: str, date: str, location: str,
    gpa: nullable, notes: nullable, coursework: nullStrs, highlights: nullStrs,
  })),
  experience: list(obj({
    id: str, technical: { type: "boolean" } as const, title: str, subtitle: str, date: str,
    location: str, type: str, tags: strs, highlights: strs,
  })),
  research: list(obj({ id: str, title: str, subtitle: str, date: str, location: str, supervisor: nullable, description: str })),
  projects: list(obj({
    id: str, title: str, event: nullable, award: nullable, date: str, url: nullable, type: str,
    tags: strs, team: nullStrs, description: str, highlights: nullStrs,
  })),
  skills: list(obj({ category: str, items: strs })),
  volunteering: list(obj({ id: str, role: str, organization: str, date: str, location: nullable, highlights: strs })),
  awards: list(obj({ id: str, name: str, issuer: str, date: str })),
  certifications: list(obj({ name: str, issuer: str, issued: str, expires: nullable })),
  languages: list(obj({ language: str, proficiency: str })),
  // catch-all so new résumé sections show up without code changes
  otherSections: list(obj({ id: str, title: str, items: list(obj({
    id: str, title: str, subtitle: nullable, date: nullable, location: nullable, url: nullable, tags: strs, highlights: strs,
  })) })),
};

// The whole schema is too large for the API to compile in one request
// ("compiled grammar is too large"), so parse in groups that each compile.
const GROUPS: (keyof typeof sections)[][] = [
  ["name", "contact", "education", "research"],
  ["experience"],
  ["projects"],
  ["skills", "volunteering", "awards", "certifications", "languages", "otherSections"],
];

async function parseWithClaude(latexSource: string): Promise<ResumeData> {
  console.log(`   Sending to Claude in ${GROUPS.length} parts...`);

  const parts = await Promise.all(GROUPS.map(async (keys) => {
    const schema = obj(Object.fromEntries(keys.map((k) => [k, sections[k]])) as Record<string, object>);

    // The résumé JSON can exceed 8K output tokens, so give plenty of headroom
    // and stream — large max_tokens on a non-streaming request risks an HTTP
    // timeout (the SDK guards against this).
    const message = await anthropic.messages.stream({
      model: RESUME_MODEL,
      max_tokens: 32000,
      output_config: { format: jsonSchemaOutputFormat(schema) },
      messages: [{
        role: "user",
        content: `
You are parsing a LaTeX resume into structured JSON.
Extract only these sections: ${keys.join(", ")}.

Rules:
- id fields: kebab-case slugs, e.g. "exp-rbc", "proj-foodbridge"
- technical field on experience: true if the role is technical, false otherwise
- Use null for any field the resume doesn't mention.
- skills: one entry per skill category, using the resume's own category names
- otherSections: resume sections whose content doesn't belong in any of: name, contact, education, experience, research, projects, skills, volunteering, awards, certifications, languages. Don't repeat content placed elsewhere. Empty array if none.

LATEX SOURCE:
${latexSource}
        `.trim()
      }]
    }).finalMessage();

    if (message.stop_reason === "max_tokens") {
      throw new Error(
        `Claude's response for ${keys.join(", ")} was truncated at max_tokens — increase max_tokens in parseWithClaude.`
      );
    }
    // null when the model refused, so the output may not match the schema
    if (!message.parsed_output) {
      throw new Error(`Claude returned no structured output for ${keys.join(", ")} (stop_reason: ${message.stop_reason}).`);
    }
    return message.parsed_output;
  }));

  return Object.assign({}, ...parts);
}

// ── step 3: build embeddable chunks ───────────────────────────────────────────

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

// ── step 4: embed all chunks ──────────────────────────────────────────────────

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

// ── step 5: upsert rows, then prune leftovers ───────────────────────────────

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
  console.log("\n📄  Reading resume.tex...");
  const latexSource = readLatex("./app/data/resume.tex");
  console.log(`    ${latexSource.length} characters`);

  console.log("\n🤖  Parsing with Claude...");
  const parsed = await parseWithClaude(latexSource);

  const outPath = "./app/data/experiences.json";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2));
  console.log(`    Wrote ${outPath}`);

  console.log("\n🧩  Building chunks...");
  const chunks = buildChunks(parsed);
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