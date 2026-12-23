import assert from "node:assert/strict"
import test from "node:test"
import { groups, pair } from "../app/lib/content"
import type { Experience, Project, ResumeData, SiteCopy } from "../app/lib/types"
import { compareNumbers } from "../scripts/compare-numbers"
import { applyReply, draftCopy, formatCopy, planCopy } from "../scripts/draft-copy"

const job = (title: string, subtitle: string, technical: boolean, highlight: string) =>
  ({ id: title, title, subtitle, technical, date: "Sep 2026 -- Dec 2026", tags: [], highlights: [highlight] }) as unknown as Experience
const project = (title: string, description: string) => ({ id: title, title, date: "2026", description, tags: [], highlights: null }) as unknown as Project

const site: SiteCopy = {
  title: "Title", description: "Description", headline: "Hi", intro: "Intro", starters: [],
  work: [{ match: ["BCI"], name: "BCI" }, { match: ["RBC"], name: "RBC" }],
  projects: [{ match: ["Store"], name: "Store" }],
  moreProjects: [{ match: ["Bridge"], name: "Bridge" }],
  leadership: [{ match: ["Leader"], name: "Residence" }],
}
const before = {
  experience: [job("Engineer", "BCI", true, "Cost $0.21."), job("Mentee", "RBC", true, "Models"), job("Leader", "UVic", false, "Led 12")],
  projects: [project("Store", "Apps"), project("Bridge", "Food"), project("Old bot", "Weather")],
  volunteering: [],
} as unknown as ResumeData

// `list: names` of what would be drafted after changing the résumé
function plan(change: (resume: ResumeData) => void) {
  const after = structuredClone(before)
  change(after)
  const full = planCopy(site, before, after)
  const { next, drafts, jobsChanged } = full
  return { after, full, next, jobsChanged, drafts: drafts.map((d) => `${d.list}: ${d.copy.name}`) }
}

test("unchanged entries keep their copy, even if tags or punctuation differ", () => {
  const { next, drafts, jobsChanged } = plan((r) => {
    r.experience[0].highlights = ["Cost  $0.21"]
    r.experience[0].tags = ["Python"]
    r.projects[0].id = "new-id"
  })
  assert.deepEqual([next, drafts, jobsChanged], [site, [], false])
})

test("an unchanged résumé makes no paid request", async () => {
  delete process.env.ANTHROPIC_API_KEY // a request would fail
  assert.deepEqual(await draftCopy(site, before, structuredClone(before)), site)
})

test("a changed entry is redrafted, and only that one", () => {
  assert.deepEqual(plan((r) => { r.experience[0].highlights = ["Cost $0.15."] }).drafts, ["work: BCI"])
  assert.deepEqual(plan((r) => { r.experience[0].highlights = ["Cost $02.1."] }).drafts, ["work: BCI"])
  assert.deepEqual(plan((r) => { r.projects[1].description = "Food for 9 shelters" }).drafts, ["moreProjects: Bridge"])
})

test("new entries get a block in the right list", () => {
  const { next, drafts, jobsChanged } = plan((r) => {
    r.experience.unshift(job("Analyst", "Acme", true, "New"), job("Captain", "Club", false, "New"))
    r.projects.unshift(project("Robot", "New"))
    r.volunteering.push({ id: "v", role: "Judge", organization: "School", date: "2026", location: null, highlights: [] })
  })
  assert.deepEqual(drafts, ["work: Analyst", "leadership: Captain", "moreProjects: Robot"])
  assert.equal(next.moreProjects[0].name, "Robot")
  assert.equal(jobsChanged, true)
})

test("removed entries lose their copy", () => {
  const { next, drafts } = plan((r) => { r.experience.splice(1, 1); r.projects.splice(0, 1) })
  assert.deepEqual([next.work.map((c) => c.name), next.projects, drafts], [["BCI"], [], []])
})

test("a second job at the same employer gets its own block", () => {
  const { after, next, drafts } = plan((r) => { r.experience.unshift(job("Senior Engineer", "BCI", true, "New")) })
  assert.deepEqual(drafts, ["work: Senior Engineer"])
  // The page pairs them the same way
  assert.deepEqual(pair(groups(after).jobs, next.work).map((w) => w.entries[0].title), ["Senior Engineer", "Engineer", "Mentee"])
})

test("a second term in the same job leaves the first term's copy alone", () => {
  const { after, next, drafts } = plan((r) => { r.experience.unshift({ ...job("Engineer", "BCI", true, "New"), date: "May 2027 -- Present" }) })
  assert.deepEqual(drafts, ["work: Engineer"])
  assert.deepEqual(pair(groups(after).jobs, next.work).map((w) => [w.copy.name, w.entries[0].date]).slice(0, 2),
    [["Engineer", "May 2027 -- Present"], ["BCI", "Sep 2026 -- Dec 2026"]])
})

test("a project with a similar name can't take over existing copy", () => {
  const { after, next } = plan((r) => { r.projects.unshift(project("Store v2", "New")) })
  assert.equal(pair(groups(after).projects, next.projects)[0].entries[0].title, "Store")
})

test("Claude's drafts go to the right blocks", () => {
  const { full } = plan((r) => { r.experience[1].highlights = ["Better"]; r.projects.unshift(project("Robot", "New")) })
  const block = { name: "", tagline: null, lead: null, facts: [], systems: [], ask: null, link: null }
  const blocks = [{ ...block, item: 0, name: "RBC", facts: [{ value: "1", result: "r", how: "h" }] }, { ...block, item: 1, name: "Robot", lead: "Hi" }]
  const copy = applyReply(full, { intro: "New intro", starters: ["Q"], blocks })
  assert.deepEqual(copy.work, [site.work[0], { match: ["RBC"], name: "RBC", facts: [["1", "r", "h"]] }])
  assert.deepEqual(copy.moreProjects, [{ match: ["Robot"], name: "Robot", lead: "Hi" }, site.moreProjects[0]])
  assert.equal(copy.intro, "New intro")
  assert.equal(applyReply({ ...full, jobsChanged: false }, { intro: "New", starters: [], blocks }).intro, site.intro)
  assert.throws(() => applyReply(full, { intro: "", starters: [], blocks: blocks.reverse() }))
})

test("saving the copy keeps its content, with each fact on one line", () => {
  const copy = { ...site, work: [{ match: ["BCI"], name: "BCI", facts: [["$1", 'a "quoted" result', "how"]] }] } as SiteCopy
  assert.deepEqual(JSON.parse(formatCopy(copy)), copy)
  assert.ok(formatCopy(copy).includes(String.raw`["$1", "a \"quoted\" result", "how"]`))
})

test("numbers lost from or added to the résumé are reported", () => {
  const latex = String.raw`99 \begin{document}\vspace{4pt} Saved \$1,048 and 80\% % old: 7`
  assert.deepEqual(compareNumbers(latex, { name: "Saved $1,048" } as ResumeData), { lost: ["80"], extra: [] })
  assert.deepEqual(compareNumbers(latex, { name: "$1,048, 80% and 7" } as ResumeData), { lost: [], extra: ["7"] })
})
