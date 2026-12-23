import { RESUME_PDF } from "../../lib/links"
import { resume } from "../../lib/content"
import ContactForm from "../ContactForm"
import { Lead } from "../Entry"

const link = "underline decoration-1 underline-offset-4"

export default function Contact() {
  const { email, github, linkedin } = resume.contact
  return (
    <section id="contact" className="section wrap">
      <h2>Get in touch</h2>
      <div className="grid gap-[clamp(32px,7vw,110px)] lg:grid-cols-2">
        <div>
          <Lead>I’m open to co-op and internship roles. Send a note here, email me, or take the résumé with you.</Lead>
          <p className="mt-4 text-dim">My full name is {resume.name}, and I’m based in Victoria, BC. Away from work I travel and play video games.</p>
          <ul className="mt-8 grid gap-2 text-lg">
            <li><a href={RESUME_PDF} download className={link}>Download résumé</a></li>
            <li><a href={`mailto:${email}`} className={link}>{email}</a></li>
            <li><a href={github} target="_blank" rel="noreferrer" className={link}>GitHub</a></li>
            <li><a href={linkedin} target="_blank" rel="noreferrer" className={link}>LinkedIn</a></li>
          </ul>
        </div>
        <ContactForm />
      </div>
    </section>
  )
}
