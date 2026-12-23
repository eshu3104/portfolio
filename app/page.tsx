import Footer from "./components/Footer"
import Contact from "./components/sections/Contact"
import Hero from "./components/sections/Hero"
import Leadership from "./components/sections/Leadership"
import Projects from "./components/sections/Projects"
import Record from "./components/sections/Record"
import Skills from "./components/sections/Skills"
import Work from "./components/sections/Work"
import { site } from "./lib/content"

export default function Home() {
  return (
    <>
      <main>
        <Hero headline={site.headline} intro={site.intro} starters={site.starters} />
        <Work />
        <Projects />
        <Leadership />
        <Record />
        <Skills />
        <Contact />
      </main>
      <Footer />
    </>
  )
}
