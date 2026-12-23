import type { ReactNode } from "react"
import { formatDate, type Role } from "../lib/content"
import type { Copy, Fact } from "../lib/types"
import AskButton from "./AskButton"

export function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl className="mt-6 mb-4 max-w-[47.5rem]">
      {rows.map(([value, result, how]) => (
        <div key={result} className="grid items-baseline gap-x-5 gap-y-1 py-3 sm:grid-cols-[8.25rem_1fr]">
          <dt className="text-[1.75rem] leading-tight font-medium tracking-tight tabular-nums">{value}</dt>
          <dd className="text-dim">
            <span className="block text-[1.1875rem] leading-snug font-medium text-ink">{result}</span>
            {how}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function Details({ label, items, tags = [] }: { label: string; items: string[]; tags?: string[] }) {
  return (
    <details>
      <summary className="list-inside py-2 font-medium">{label}</summary>
      <ul className="max-w-[68ch] list-disc space-y-2.5 py-2 pl-5 text-dim">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
        {tags.length > 0 && <li>Tools and topics: {tags.join(", ")}</li>}
      </ul>
    </details>
  )
}

export function Entry({ name, lines, children }: { name: string; lines: string[]; children: ReactNode }) {
  return (
    <article className="split border-t border-line py-11">
      <header>
        <h3 className="mb-2">{name}</h3>
        {lines.map((line, i) => (
          <p key={i} className={i % 2 ? "text-dim" : "not-first-of-type:mt-3"}>
            {line}
          </p>
        ))}
      </header>
      <div>{children}</div>
    </article>
  )
}

export function Lead({ children }: { children: ReactNode }) {
  return <p className="max-w-[34em] text-[clamp(21px,2vw,1.75rem)] leading-snug tracking-tight text-pretty">{children}</p>
}

export function RoleEntry({ copy, entries }: { copy: Copy; entries: Role[] }) {
  const highlights = entries.flatMap((e) => e.highlights)
  const lines = entries.flatMap((e) => [
    e.title,
    [e.subtitle !== copy.name && e.subtitle, formatDate(e.date), e.location].filter(Boolean).join(", "),
  ])
  return (
    <Entry name={copy.name} lines={lines}>
      {copy.lead && <Lead>{copy.lead}</Lead>}
      {copy.systems?.map((system) => (
        <div key={system.name} className="mt-8 border-line not-first-of-type:border-t not-first-of-type:pt-7">
          <h4>
            {system.name} <span className="ml-1.5 text-[1.0625rem] font-normal whitespace-nowrap text-dim">{system.state}</span>
          </h4>
          <p className="mt-1.5 max-w-[60ch]">{system.text}</p>
          <Facts rows={system.facts} />
        </div>
      ))}
      {copy.facts && <Facts rows={copy.facts} />}
      <Details label={`All ${highlights.length} details`} items={highlights} tags={entries.flatMap((e) => e.tags)} />
      {copy.ask && <AskButton question={copy.ask} />}
    </Entry>
  )
}
