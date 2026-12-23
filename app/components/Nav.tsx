"use client"
import Link from "next/link"
import { useRef, useState, type KeyboardEvent } from "react"
import { useDark } from "../hooks/useDark"
import { RESUME_PDF } from "../lib/links"

// Full paths, so they also work from the privacy page
const links = [
  ["Work", "/#work"],
  ["Projects", "/#projects"],
  ["Leadership", "/#leadership"],
  ["Awards", "/#awards"],
  ["Skills", "/#skills"],
  ["Contact", "/#contact"],
]

function setTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark)
  try {
    localStorage.setItem("theme", dark ? "dark" : "light")
  } catch {} // storage can be blocked; the theme still changes for this visit
}

export default function Nav() {
  const dark = useDark()
  const themeLabel = dark ? "Use light theme" : "Use dark theme"
  const [open, setOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !open) return
    setOpen(false)
    menuButton.current?.focus()
  }

  return (
    <nav aria-label="Main" className="sticky top-0 z-10 bg-bg" onKeyDown={closeOnEscape}>
      <div className="wrap flex h-16 items-center gap-x-6.5 text-base">
        <Link href="/#home" className="mr-auto font-semibold">
          Eshu Belgotra
        </Link>
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="menu"
          className="py-2.5 lg:hidden"
        >
          Menu
        </button>
        <div
          id="menu"
          className={`${open ? "grid" : "hidden"} absolute inset-x-0 top-16 border-b border-line bg-bg px-[clamp(20px,4vw,56px)] pb-4 text-lg lg:static lg:flex lg:gap-6.5 lg:border-0 lg:p-0 lg:text-base`}
        >
          {links.map(([label, href]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className="py-2.5 underline-offset-4 hover:underline">
              {label}
            </Link>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setTheme(!dark)}
          aria-label={themeLabel}
          title={themeLabel}
          className="-mx-3 grid size-11 place-items-center rounded-lg hover:bg-panel"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {dark ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </>
            ) : (
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
            )}
          </svg>
        </button>
        <a href={RESUME_PDF} download className="rounded-lg bg-accent px-4 py-2 font-medium text-on-accent max-[360px]:hidden">
          Résumé
        </a>
      </div>
    </nav>
  )
}
