"use client"
import { useEffect } from "react"

// Links like /#certifications point at a closed panel, so open it on arrival.
export default function OpenLinkedDetails() {
  useEffect(() => {
    const open = () => {
      const target = document.getElementById(location.hash.slice(1))
      if (target instanceof HTMLDetailsElement) target.open = true
    }
    open()
    addEventListener("hashchange", open)
    return () => removeEventListener("hashchange", open)
  }, [])
  return null
}
