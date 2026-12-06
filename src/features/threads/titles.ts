import { prisma } from "@/lib/prisma"
import {
  chatJSON,
  pickTagModel,
} from "@/features/notes/services/ollama.service"

// A short title for a thread: the idea its highlights share, named by the
// local model. Kept for this server's lifetime, keyed by the highlights in
// the thread, so a thread is only named once (until it changes).

const TITLE_PROMPT = `You name a thread of passages from someone's private journal, written on different days about the same idea.
Give a short title (2 to 5 words) naming that shared idea, the way a chapter title would. Use plain words from the journal's own world; no quotation marks, no ending punctuation, not a full sentence.`

const store = globalThis as unknown as {
  __threadTitles?: Map<string, string>
  __threadTitling?: Promise<unknown>
}
const titles: Map<string, string> = (store.__threadTitles ??= new Map())

export const threadKey = (quoteIds: string[]) => [...quoteIds].sort().join(",")

export const knownTitle = (quoteIds: string[]) =>
  titles.get(threadKey(quoteIds)) ?? null

export async function titleThread(quoteIds: string[]) {
  const key = threadKey(quoteIds)
  const known = titles.get(key)
  if (known) return known

  // one at a time, so a page of threads doesn't swamp the local model
  const previous = store.__threadTitling ?? Promise.resolve()
  const work = previous
    .catch(() => {})
    .then(async () => {
      const again = titles.get(key)
      if (again) return again
      const quotes = await prisma.quote.findMany({
        where: { id: { in: quoteIds } },
        select: { quote: true },
      })
      if (quotes.length === 0) return null
      const model = await pickTagModel()
      const { title } = await chatJSON<{ title: string }>(
        TITLE_PROMPT,
        quotes.map((q, i) => `${i + 1}. ${q.quote}`).join("\n"),
        {
          type: "object",
          properties: { title: { type: "string" } },
          required: ["title"],
        },
        { temperature: 0.2, model },
      )
      const clean = String(title ?? "")
        .replace(/^["“'”]+|["“'”.!?]+$/g, "")
        .trim()
        .slice(0, 60)
      if (!clean) return null
      const named = clean[0].toUpperCase() + clean.slice(1)
      titles.set(key, named)
      return named
    })
  store.__threadTitling = work
  return work
}

// ---- a line under the title ------------------------------------------------
// One sentence reminding you what the thread is: the conversation these
// passages have been having with each other, over time. Kept like titles
// (this server's lifetime, keyed by the thread's passages), and written one
// at a time in the same queue.

const SUMMARY_PROMPT = `You read a thread of passages from someone's private journal, written on different days and given oldest first. They are one ongoing conversation the writer has been having with themselves.
In one sentence of at most 25 words, remind the writer what that conversation is: what they keep coming back to, and where it has gone. Speak to them as "you". Plain words; no quotation marks; don't start with "This thread" or "These passages".`

const summaries: Map<string, string> = ((
  globalThis as unknown as { __threadSummaries?: Map<string, string> }
).__threadSummaries ??= new Map())

// a thread's passages: highlight ids, and question ids as "q-…"
export async function summarizeThread(memberIds: string[]) {
  const key = threadKey(memberIds)
  const known = summaries.get(key)
  if (known) return known

  const previous = store.__threadTitling ?? Promise.resolve()
  const work = previous
    .catch(() => {})
    .then(async () => {
      const again = summaries.get(key)
      if (again) return again
      const questionIds = memberIds
        .filter((id) => id.startsWith("q-"))
        .map((id) => id.slice(2))
      const quoteIds = memberIds.filter((id) => !id.startsWith("q-"))
      const [quotes, questions] = await Promise.all([
        prisma.quote.findMany({
          where: { id: { in: quoteIds } },
          select: { quote: true, note: { select: { date: true } } },
        }),
        prisma.question.findMany({
          where: { id: { in: questionIds } },
          select: { text: true, note: { select: { date: true } } },
        }),
      ])
      const passages = [
        ...quotes.map((q) => ({ text: q.quote, date: q.note.date })),
        ...questions.map((q) => ({ text: q.text, date: q.note.date })),
      ].sort((a, b) => +a.date - +b.date)
      if (passages.length < 2) return null
      const model = await pickTagModel()
      const { summary } = await chatJSON<{ summary: string }>(
        SUMMARY_PROMPT,
        passages
          .map(
            (p, i) =>
              `${i + 1}. (${p.date.toISOString().slice(0, 10)}) ${p.text}`,
          )
          .join("\n"),
        {
          type: "object",
          properties: { summary: { type: "string" } },
          required: ["summary"],
        },
        { temperature: 0.3, model },
      )
      const clean = String(summary ?? "")
        .replace(/^["“'”]+|["“'”]+$/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 220)
      if (!clean) return null
      const line = clean[0].toUpperCase() + clean.slice(1)
      summaries.set(key, line)
      return line
    })
  store.__threadTitling = work
  return work
}

export const knownSummary = (memberIds: string[]) =>
  summaries.get(threadKey(memberIds)) ?? null
