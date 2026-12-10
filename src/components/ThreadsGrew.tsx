"use client"

import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { usePublicView } from "@/components/usePublicView"
import {
  lastSeen,
  markSeen,
  THREADS_SEEN_EVENT,
} from "@/components/threadsSeen"

// Beside Threads in the nav: how many threads are new, and how many your
// writing has added to, since you last looked ("1 new · 2 grew"). Checked on each page change and when
// you come back to the window, at most once a minute.
type News = { grew: number; fresh: number }
const NONE: News = { grew: 0, fresh: 0 }
let cache: { since: number; at: number; news: News } | null = null

export function ThreadsGrew() {
  const pathname = usePathname()
  const readOnly = usePublicView()
  const [news, setNews] = useState<News>(NONE)

  useEffect(() => {
    if (readOnly) return
    let alive = true
    const check = async () => {
      if (pathname.startsWith("/threads")) return setNews(NONE)
      const since = lastSeen()
      // first time here: count from now on
      if (!since) return markSeen()
      if (cache && cache.since === since && Date.now() - cache.at < 60_000)
        return setNews(cache.news)
      const res = await fetch(`/api/threads/grew?since=${since}`).catch(
        () => null,
      )
      if (!res?.ok || !alive) return
      const data = (await res.json()) as Partial<News>
      const news = { grew: data.grew ?? 0, fresh: data.fresh ?? 0 }
      cache = { since, at: Date.now(), news }
      if (alive) setNews(news)
    }
    const seen = () => {
      cache = null
      setNews(NONE)
    }
    void check()
    window.addEventListener("focus", check)
    window.addEventListener(THREADS_SEEN_EVENT, seen)
    return () => {
      alive = false
      window.removeEventListener("focus", check)
      window.removeEventListener(THREADS_SEEN_EVENT, seen)
    }
  }, [pathname, readOnly])

  const { grew, fresh } = news
  if (grew === 0 && fresh === 0) return null
  const said = [
    fresh && `${fresh} new ${fresh === 1 ? "thread" : "threads"}`,
    grew &&
      `${grew} ${grew === 1 ? "thread" : "threads"} your writing added to`,
  ].filter(Boolean)
  return (
    <span
      title={`${said.join(", and ")} since you last looked`}
      className="ml-auto flex items-center gap-1 rounded-full bg-ember/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-ember"
    >
      <span
        aria-hidden
        className="h-1.5 w-1.5 animate-pulse rounded-full bg-ember"
      />
      {[fresh && `${fresh} new`, grew && `${grew} grew`]
        .filter(Boolean)
        .join(" · ")}
    </span>
  )
}
