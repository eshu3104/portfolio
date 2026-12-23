import { work } from "../../lib/content"
import { RoleEntry } from "../Entry"

export default function Work() {
  return (
    <section id="work" className="section wrap">
      {/* Old links to the timeline tab land here */}
      <span id="timeline" />
      <h2>Where I’ve worked</h2>
      {work.map((role) => (
        <RoleEntry key={role.entries[0].id} {...role} />
      ))}
    </section>
  )
}
