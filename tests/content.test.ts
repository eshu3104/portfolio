import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import test from "node:test"
import { resume } from "../app/lib/content"

const page = ".next/server/app/index.html"

// Reads the built page, so run `npm run build` first
test("everything in the résumé data is on the page", { skip: !existsSync(page) && "no build yet" }, () => {
  const clean = (s: string) => s.replace(/&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&")
  const html = clean(readFileSync(page, "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, ""))
  const expected = [
    ...resume.experience.flatMap((e) => [e.title, e.subtitle, ...e.highlights, ...e.tags]),
    ...resume.projects.flatMap((p) => [p.description, p.event, p.award, p.url, ...p.tags, ...(p.highlights ?? [])]),
    ...resume.volunteering.flatMap((v) => [v.role, v.organization, ...v.highlights]),
    ...resume.research.flatMap((r) => [r.subtitle, r.description]),
    ...resume.awards.flatMap((a) => [a.name, a.issuer]),
    ...resume.certifications.flatMap((c) => [c.name, c.issuer]),
    ...resume.skills.flatMap((s) => [s.category, ...s.items]),
    ...resume.otherSections.flatMap((s) => [s.title, ...s.items.flatMap((i) => [i.title, ...i.highlights])]),
  ]
  const missing = expected.filter((text) => text && !html.includes(text))
  assert.deepEqual(missing, [])
})
