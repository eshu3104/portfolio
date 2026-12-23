import type { Metadata } from "next"
import Footer from "./components/Footer"
import LightGrid from "./components/LightGrid"
import Contact from "./components/sections/Contact"
import Hero from "./components/sections/Hero"
import Leadership from "./components/sections/Leadership"
import Projects from "./components/sections/Projects"
import Record from "./components/sections/Record"
import Skills from "./components/sections/Skills"
import Work from "./components/sections/Work"
import { resume, site } from "./lib/content"

export const metadata: Metadata = { alternates: { canonical: "/" } }

// Tells search engines that this page, GitHub and LinkedIn are all about the same person
const profile = {
  "@context": "https://schema.org",
  "@type": "ProfilePage",
  mainEntity: {
    "@type": "Person",
    name: "Eshu Belgotra",
    alternateName: resume.name,
    description: site.description,
    url: "https://www.eshu.earth",
    sameAs: [resume.contact.linkedin, resume.contact.github],
    affiliation: { "@type": "CollegeOrUniversity", name: "University of Victoria" },
  },
}

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(profile).replace(/</g, "\\u003c") }}
      />
      <LightGrid />
      <main>
        <Hero headline={site.headline} intro={site.intro} starters={site.starters} />
        <div className="calm">
          <Work />
          <Projects />
          <Leadership />
          <Record />
          <Skills />
          <Contact />
        </div>
      </main>
      <div className="calm flow-root">
        <Footer />
      </div>
    </>
  )
}
