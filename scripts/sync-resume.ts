// scripts/sync-resume.ts
//
// Usage:
//   npm run sync-resume
//
// Required env vars (put in .env.local for local runs, GitHub Secrets for CI):
//   ANTHROPIC_API_KEY

import fs from "fs";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { resume } from "../app/lib/content";
import { RESUME_MODEL } from "../app/lib/models";
import type { ResumeData } from "../app/lib/types";

// ── clients ───────────────────────────────────────────────────────────────────

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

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

async function parseWithClaude(latexSource: string, current: ResumeData): Promise<ResumeData> {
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
- Each \\resumeSubheading or project heading is exactly one entry in the section it appears in. Named projects under a job are part of that job, not entries of their own
- contact links are full URLs starting with https://
- highlights: the text under an entry in order, word for word, without the LaTeX. An unbulleted intro line, such as "Name (status): what it is", is its own highlight before its bullets. For a project, that line is the description instead
- tags: an entry's tools and topics, including every tool on its "Stack:" lines. Don't repeat those lines in highlights
- skills: one entry per skill category, using the resume's own category names
- otherSections: resume sections whose content doesn't belong in any of: name, contact, education, experience, research, projects, skills, volunteering, awards, certifications, languages. Don't repeat content placed elsewhere. Empty array if none.

CURRENT JSON is the result for an earlier version of the resume. Start from it so that ids, names, tags and wording stay the same. Add what it lacks, correct what no longer matches the resume or breaks a rule, and remove what the resume no longer has.

CURRENT JSON:
${JSON.stringify(Object.fromEntries(keys.map((k) => [k, current[k]])))}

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

// ── step 3: check nothing was lost ────────────────────────────────────────────

function missingNumbers(latexSource: string, data: ResumeData): string[] {
  const text = latexSource
    .slice(latexSource.indexOf("\\begin{document}"))
    .replace(/(?<!\\)%.*/g, "")                        // comments
    .replace(/-?[\d.]+(pt|em|cm|in|\\textwidth)\b/g, "") // layout sizes
    .replace(/\\(?=[$%])/g, "");
  const numbers = (s: string) => new Set(s.match(/\d+(?:[.,]\d+)*/g));
  const found = numbers(JSON.stringify(data));
  return [...numbers(text)].filter((n) => !found.has(n));
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\n📄  Reading resume.tex...");
  const latexSource = readLatex("./app/data/resume.tex");
  console.log(`    ${latexSource.length} characters`);

  console.log("\n🤖  Parsing with Claude...");
  const parsed = await parseWithClaude(latexSource, resume);

  // "::warning::" also shows on the GitHub run's summary page
  const missing = missingNumbers(latexSource, parsed);
  if (missing.length) console.log(`::warning::In resume.tex but not in the result: ${missing.join(", ")}`);

  const outPath = "./app/data/experiences.json";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2));
  console.log(`    Wrote ${outPath}`);

  console.log("\n✅  Done.\n");
}

main().catch((err) => {
  console.error("\n❌", err.message);
  process.exit(1);
});