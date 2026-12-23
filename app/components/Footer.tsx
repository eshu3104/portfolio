import Link from "next/link"
import { resume } from "../lib/content"

// Shaped like the robot's visor, in both themes
export default function Footer() {
  const { email } = resume.contact
  return (
    <footer className="wrap mt-[clamp(72px,9vw,8.125rem)] rounded-t-[clamp(28px,5vw,72px)] border-[5px] border-b-0 border-rim bg-[#060607] px-5 pt-[clamp(36px,6vw,80px)] pb-7 text-center text-[0.9375rem] text-[#a8a9ad] [--accent:#eaf2ff]">
      <a
        href={`mailto:${email}`}
        className="mb-[clamp(28px,5vw,64px)] block font-led text-[clamp(18px,5.6vw,5.25rem)] leading-[1.1] font-black text-[#eaf2ff]"
      >
        {email}
      </a>
      © 2026 Eshu Belgotra.{" "}
      <Link href="/privacy" className="underline underline-offset-4">
        Privacy policy
      </Link>
    </footer>
  )
}
