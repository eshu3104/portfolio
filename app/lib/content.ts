import resumeJson from "../data/experiences.json"
import siteJson from "../data/site.json"
import type { Copy, Project, ResumeData, SiteCopy } from "./types"

export const resume = resumeJson as ResumeData
export const site = siteJson as unknown as SiteCopy

export interface Role {
  id: string
  title: string
  subtitle: string
  date: string
  location: string | null
  tags: string[]
  highlights: string[]
}

// Moves the entries each piece of copy names out of `pool`. What stays in the pool has no copy,
// so the page shows its résumé text instead and a sync can never hide anything.
function pair<T extends { title: string; subtitle?: string }>(pool: T[], copies: Copy[]) {
  return copies.flatMap((copy) => {
    const entries = copy.match.flatMap((name) => {
      const i = pool.findIndex((e) => `${e.title} ${e.subtitle ?? ""}`.toLowerCase().includes(name.toLowerCase()))
      return i === -1 ? [] : pool.splice(i, 1)
    })
    return entries.length ? [{ copy, entries }] : []
  })
}

const jobs = resume.experience.filter((e) => e.technical)
const others = resume.experience.filter((e) => !e.technical)
const volunteering: Role[] = resume.volunteering.map((v) => ({ ...v, title: v.role, subtitle: v.organization, tags: [] }))

export const work: { copy: Copy; entries: Role[] }[] = pair(jobs, site.work)
work.push(...jobs.map((e) => ({ copy: { match: [], name: e.subtitle }, entries: [e] })))

const people = [...others, ...volunteering]
export const leadership = pair<Role>(people, site.leadership)
export const earlierRoles = people.filter((r) => !volunteering.includes(r))
export const otherVolunteering = people.filter((r) => volunteering.includes(r))

export const otherProjects: Project[] = [...resume.projects]
export const projects = pair(otherProjects, site.projects)
export const moreProjects = pair(otherProjects, site.moreProjects)

// "Sep 2026 -- Dec 2026" reads as "Sep to Dec 2026"
export const formatDate = (date: string) => date.replace(/(\w+) (\d{4}) -{1,2} (\w+) \2/, "$1 to $3 $2").replace(/ -{1,2} /, " to ")
