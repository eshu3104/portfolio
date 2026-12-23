import resumeJson from "../data/experiences.json"
import siteJson from "../data/site.json"
import type { Copy, ResumeData, SiteCopy } from "./types"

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
export function pair<T extends { title: string; subtitle?: string }>(pool: T[], copies: Copy[]) {
  return copies.flatMap((copy) => {
    const entries = copy.match.flatMap((name) => {
      const names = pool.map((e) => `${e.title} ${e.subtitle ?? ""}`.trim().toLowerCase())
      const wanted = name.toLowerCase()
      // An exact name wins, so "App Store" doesn't match "App Store v2" first
      const i = names.includes(wanted) ? names.indexOf(wanted) : names.findIndex((n) => n.includes(wanted))
      return i === -1 ? [] : pool.splice(i, 1)
    })
    return entries.length ? [{ copy, entries }] : []
  })
}

// The résumé entries that copy can cover. The sync script drafts copy from the same groups.
export function groups(data: ResumeData) {
  const volunteering: Role[] = data.volunteering.map((v) => ({ ...v, title: v.role, subtitle: v.organization, tags: [] }))
  return {
    jobs: data.experience.filter((e) => e.technical),
    people: [...data.experience.filter((e) => !e.technical), ...volunteering],
    projects: [...data.projects],
  }
}

const { jobs, people, projects: otherProjects } = groups(resume)
const experience: Role[] = resume.experience
export { otherProjects }

export const work: { copy: Copy; entries: Role[] }[] = pair(jobs, site.work)
work.push(...jobs.map((e) => ({ copy: { match: [], name: e.subtitle }, entries: [e] })))
work.sort((a, b) => experience.indexOf(a.entries[0]) - experience.indexOf(b.entries[0]))

export const leadership = pair<Role>(people, site.leadership)
export const earlierRoles = people.filter((r) => experience.includes(r))
export const otherVolunteering = people.filter((r) => !experience.includes(r))

export const projects = pair(otherProjects, site.projects)
export const moreProjects = pair(otherProjects, site.moreProjects)

// "Sep 2026 -- Dec 2026" reads as "Sep to Dec 2026"
export const formatDate = (date: string) => date.replace(/(\w+) (\d{4}) -{1,2} (\w+) \2/, "$1 to $3 $2").replace(/ -{1,2} /, " to ")
