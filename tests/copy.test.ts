import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

test("every number in the site copy is in the résumé", () => {
  const resume = readFileSync("app/data/resume.tex", "utf8").replace(/\\/g, "")
  const copy = readFileSync("app/data/site.json", "utf8")
  for (const n of copy.match(/\d[\d,./]*(?:e-\d+)?(?<![.,])/g) ?? []) {
    assert.ok(new RegExp(`(?<![\\d.,])${n.replace(/\./g, "\\.")}(?!\\d|[.,]\\d)`).test(resume), `"${n}" is not in resume.tex`)
  }
})
