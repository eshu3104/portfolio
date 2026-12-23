import type { ReactNode } from "react"
import { formatDate, otherVolunteering, resume } from "../../lib/content"
import OpenLinkedDetails from "../OpenLinkedDetails"

function Row({ title, date, note }: { title: string; date: string; note: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 border-t border-line py-3">
      <p className="font-medium">{title}</p>
      <span className="text-dim">{formatDate(date)}</span>
      <p className="col-span-2 text-dim">{note}</p>
    </div>
  )
}

function Group({ id, title, items }: { id: string; title: string; items: ReactNode[] }) {
  return (
    <details id={id}>
      <summary className="list-inside py-2 font-medium">{title}</summary>
      <ul className="list-disc space-y-2.5 py-2 pl-5">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </details>
  )
}

const list = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ")

export default function Record() {
  const { awards, research, education, certifications, otherSections } = resume
  return (
    <section id="awards" className="band mt-[clamp(88px,12vw,160px)] py-[clamp(64px,8vw,112px)]">
      <div className="wrap">
        <h2>Awards and research</h2>
        <div className="grid gap-x-[clamp(32px,7vw,110px)] gap-y-14 lg:grid-cols-[1.25fr_1fr]">
          <div>
            {awards.map((a) => (
              <Row key={a.id} title={a.name} date={a.date} note={a.issuer} />
            ))}
          </div>
          <div>
            <h3 id="research" className="mb-3.5">
              Research
            </h3>
            {research.map((r) => (
              <Row key={r.id} title={r.subtitle} date={r.date} note={`${r.title}, ${r.location}. ${r.description}`} />
            ))}
            <h3 className="mt-10 mb-3.5">Education</h3>
            {education.map((e) => (
              <Row key={e.id} title={e.school} date={e.date} note={e.degree} />
            ))}
            <div className="mt-8">
              <OpenLinkedDetails />
              <Group
                id="certifications"
                title={`${certifications.length} certifications`}
                items={certifications.map((c) => list(c.name, c.issuer, c.issued) + (c.expires ? ` (expires ${c.expires})` : ""))}
              />
              <Group
                id="volunteering"
                title={`${otherVolunteering.length} volunteering roles`}
                items={otherVolunteering.map((v) => `${list(v.title, v.subtitle, formatDate(v.date), v.location)}. ${v.highlights.join(" ")}`)}
              />
              {otherSections.map((s) => (
                <Group
                  key={s.id}
                  id={s.id}
                  title={s.title}
                  items={s.items.map((i) => {
                    const text = list(i.title, i.subtitle, i.date, i.location, ...i.tags, ...i.highlights)
                    return i.url ? <a key={i.id} href={i.url} className="underline underline-offset-4">{text}</a> : text
                  })}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
