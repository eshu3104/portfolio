"use client"
import { useEffect, useState } from "react"
import Timeline from "./Timeline"
import Projects from "./Projects"
import Skills from "./Skills"
import Cards from "./Cards"
import Awards from "./Awards"
import Certifications from "./Certifications"
import Research from "./Research"
import data from "../data/experiences.json"
import { ResumeData } from "../lib/types"

const resumeData = data as ResumeData

const fixedTabs = [
  { id: "timeline", label: "Timeline" },
  { id: "projects", label: "Projects" },
  { id: "skills", label: "Skills" },
  { id: "volunteering", label: "Volunteering" },
  { id: "research", label: "Research" },
  { id: "awards", label: "Awards" },
  { id: "certifications", label: "Certifications" },
]

// fixed tabs win if an extra section's id collides
const extraSections = resumeData.otherSections.filter((s) => !fixedTabs.some((t) => t.id === s.id))
const tabs = [...fixedTabs, ...extraSections.map((s) => ({ id: s.id, label: s.title }))]

const volunteerCards = resumeData.volunteering.map((v) => ({
  id: v.id, title: v.role, subtitle: v.organization, date: v.date,
  location: v.location ?? null, url: null, tags: [], highlights: v.highlights,
}))

export default function Tabs() {
  const [activeTab, setActiveTab] = useState("timeline")

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace("#", "")
      if (tabs.some((t) => t.id === hash)) {
        setActiveTab(hash)
      }
    }
    applyHash()
    window.addEventListener("hashchange", applyHash)
    return () => window.removeEventListener("hashchange", applyHash)
  }, [])

  const handleTab = (id: string) => {
    window.location.hash = id
    setActiveTab(id)
  }

  return (
    <section id="timeline" className="max-w-3xl mx-auto px-6 py-24">
      <div className="flex flex-wrap justify-center gap-1 sm:gap-2 bg-gray-100 dark:bg-gray-800 p-1 rounded-2xl w-full sm:w-fit mx-auto mb-8">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => handleTab(id)}
            className={`px-3 py-1 text-xs sm:text-sm sm:px-4 sm:py-1.5 rounded-full font-medium transition-colors ${
              activeTab === id
                ? "bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900"
                : "text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "timeline"       && <Timeline />}
      {activeTab === "projects"       && <Projects />}
      {activeTab === "skills"         && <Skills />}
      {activeTab === "volunteering"   && <Cards items={volunteerCards} />}
      {activeTab === "research"       && <Research />}
      {activeTab === "awards"         && <Awards />}
      {activeTab === "certifications" && <Certifications />}
      {extraSections.map((s) => activeTab === s.id && <Cards key={s.id} items={s.items} />)}
    </section>
  )
}