import type { ReactNode } from "react"
import { formatDate, moreProjects, otherProjects, projects } from "../../lib/content"
import type { Project } from "../../lib/types"
import { Details, Entry, Facts, Lead } from "../Entry"

const kinds = { hackathon: "Hackathon", academic: "Academic project", personal: "Personal project", "open-source": "Open source" }
const summary = (p: Project) => [p.event ?? kinds[p.type], p.award, formatDate(p.date)].filter(Boolean).join(", ")

function ProjectDetails({ project, label = "Details" }: { project: Project; label?: string }) {
  return <Details label={label} items={[project.description, ...(project.highlights ?? [])]} tags={project.tags} />
}

function ProjectLink({ project, children }: { project: Project; children: ReactNode }) {
  if (!project.url) return children
  return (
    <a href={project.url} target="_blank" rel="noreferrer" className="underline decoration-1 underline-offset-4">
      {children}
    </a>
  )
}

export default function Projects() {
  return (
    <section id="projects" className="section wrap">
      <h2>Things I’ve built</h2>
      {projects.map(({ copy, entries: [project] }) => (
        <Entry key={project.id} name={copy.name} lines={[copy.tagline ?? "", summary(project)]}>
          {copy.lead && <Lead>{copy.lead}</Lead>}
          {copy.facts && <Facts rows={copy.facts} />}
          <ProjectDetails project={project} label="All details" />
          {copy.link && project.url && (
            <p className="py-2 font-medium">
              <ProjectLink project={project}>{copy.link}</ProjectLink>
            </p>
          )}
        </Entry>
      ))}

      <div className="grid gap-x-[clamp(24px,4vw,64px)] gap-y-8 border-t border-line py-11 sm:grid-cols-2 lg:grid-cols-3">
        {moreProjects.map(({ copy, entries: [project] }) => (
          <div key={project.id}>
            <h3 className="text-xl font-semibold tracking-normal">
              <ProjectLink project={project}>{copy.name}</ProjectLink>
            </h3>
            <p className="mt-1 max-w-[40ch] text-dim">{copy.lead}</p>
            <p className="mt-1 text-sm text-dim">{summary(project)}</p>
            <ProjectDetails project={project} />
          </div>
        ))}
      </div>

      <div className="split border-t border-line pt-9">
        <h3>Earlier projects</h3>
        <div className="grid gap-6">
          {otherProjects.map((project) => (
            <div key={project.id}>
              <h4 className="font-medium">
                <ProjectLink project={project}>{project.title}</ProjectLink>
              </h4>
              <p className="text-dim">{summary(project)}</p>
              <ProjectDetails project={project} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
