import { earlierRoles, formatDate, leadership } from "../../lib/content"
import { Details, RoleEntry } from "../Entry"

export default function Leadership() {
  return (
    <section id="leadership" className="section wrap">
      <h2>Leading people</h2>
      {leadership.map((role) => (
        <RoleEntry key={role.entries[0].id} {...role} />
      ))}
      <div className="split border-t border-line pt-9">
        <h3>Earlier roles</h3>
        <div className="grid gap-6">
          {earlierRoles.map((role) => (
            <div key={role.id}>
              <h4 className="font-medium">{role.title}</h4>
              <p className="text-dim">{[role.subtitle, formatDate(role.date), role.location].filter(Boolean).join(", ")}</p>
              <Details label="Details" items={role.highlights} tags={role.tags} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
