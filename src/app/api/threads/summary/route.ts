import { summarizeThread } from "@/features/threads/titles"

// A line reminding you what a thread is, from the local model (cached):
// ?ids=memberId,memberId,… (questions as q-…)
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .filter(Boolean)
    .slice(0, 30)
  if (ids.length < 2) {
    return Response.json(
      { error: "Give the thread's passages" },
      { status: 400 },
    )
  }
  try {
    return Response.json({ summary: await summarizeThread(ids) })
  } catch {
    // Ollama off or busy: the thread just has no line under its title
    return Response.json({ summary: null })
  }
}
