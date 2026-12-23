"use client"
import { useSyncExternalStore } from "react"

// The `dark` class on <html> is the theme. The inline script in layout.tsx sets it before first paint.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributeFilter: ["class"] })
  return () => observer.disconnect()
}

export const useDark = () =>
  useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => true,
  )
