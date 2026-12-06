"use client"

import { useEffect, useState } from "react"
import { PUBLIC_SITE } from "@/lib/site-mode"

// lines already written, this visit: switching level or filter doesn't
// make them blink out and back
const seen = new Map<string, string>()

// Under a thread's title: one line, written by the local model, reminding
// you what the conversation in it is. Nothing shows until it's ready (or
// if the model isn't running).
export function ThreadSummary({ memberIds }: { memberIds: string[] }) {
  const ids = [...memberIds].sort().join(",")
  const [line, setLine] = useState(() => seen.get(ids) ?? null)
  const [had, setHad] = useState(ids)
  if (ids !== had) {
    setHad(ids)
    setLine(seen.get(ids) ?? null)
  }

  useEffect(() => {
    if (PUBLIC_SITE || seen.has(ids) || ids.split(",").length < 2) return
    let alive = true
    fetch(`/api/threads/summary?ids=${encodeURIComponent(ids)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d?.summary) return
        seen.set(ids, d.summary)
        if (alive) setLine(d.summary)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [ids])

  if (!line) return null
  return (
    <p className="mt-1.5 max-w-2xl font-serif text-[15px] italic leading-snug text-stone-400 [animation:fade-up_0.4s_ease-out]">
      {line}
    </p>
  )
}
