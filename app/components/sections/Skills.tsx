import { resume } from "../../lib/content"

export default function Skills() {
  return (
    <section id="skills" className="section wrap">
      <h2>What I work with</h2>
      <div className="grid gap-6">
        {resume.skills.map(({ category, items }) => (
          <div key={category} className="split gap-y-1">
            <h3 className="text-xl font-semibold tracking-normal">{category}</h3>
            <p className="max-w-[62ch] text-dim">{items.join(", ")}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
