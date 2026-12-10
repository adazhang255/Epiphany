import { getThreads } from "@/features/threads/build"
import { grownThreads, newThreads } from "@/features/threads/grew"

// How many threads grew, and how many are new, since ?since=…
// (milliseconds), for the count beside Threads in the nav.
export async function GET(req: Request) {
  const since = Number(new URL(req.url).searchParams.get("since"))
  if (!Number.isFinite(since) || since <= 0)
    return Response.json({ grew: 0, fresh: 0 })
  const { threads } = await getThreads()
  return Response.json({
    grew: grownThreads(threads, since).size,
    fresh: newThreads(threads, since).size,
  })
}
