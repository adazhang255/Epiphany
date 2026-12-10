import { prisma } from "@/lib/prisma"
import {
  buildThreads,
  type Thread,
  type ThreadQuote,
} from "@/features/notes/lib/threads"
import { highlightType } from "@/features/notes/lib/topics"
import { knownTitle } from "@/features/threads/titles"
import { parseThread } from "@/features/threads/field"
import { cachedPairs } from "@/features/threads/pairCache"
import { addedAt } from "@/features/threads/grew"
import { getStarred, THREAD_STARS } from "@/features/notes/stars"

// Every thread on the Threads page, from three sources:
//   - "pinned": passages you put in a thread (their `thread` is that id)
//   - "auto": everything else, grouped by similarity (`thread` empty)
//   - "qa": a question with the answers later entries gave it
// Passages you took out of threads (`thread` = "none") are left out.

import {
  MATCH,
  type MatchLevel,
  type ThreadView,
} from "@/features/threads/match"
export { MATCH, type MatchLevel, type ThreadView }

// A thread's latest passage: by its entry's date, then by its id (so
// passages from the same entry or day always come out the same way).
function latest(t: Pick<ThreadView, "members">) {
  return t.members.reduce((a, b) =>
    b.date.getTime() > a.date.getTime() ||
    (b.date.getTime() === a.date.getTime() && b.id > a.id)
      ? b
      : a,
  )
}

// Most recently continued thread first. Depends only on the passages, never
// on the thread's kind, name or place in the list.
export function byLatest(
  a: Pick<ThreadView, "members">,
  b: Pick<ThreadView, "members">,
) {
  const [x, y] = [latest(a), latest(b)]
  return (
    y.date.getTime() - x.date.getTime() ||
    (y.id > x.id ? 1 : y.id < x.id ? -1 : 0)
  )
}

export async function getThreads(level: MatchLevel = "related") {
  const { byLevel, missing } = await getThreadsAt([level])
  return { threads: byLevel[level], missing }
}

// The threads at several match levels at once. Passages are loaded without
// their embeddings: which ones are alike is kept between visits (see
// pairCache), and only new or changed ones are compared.
export async function getThreadsAt<L extends MatchLevel>(levels: L[]) {
  const note = {
    select: { id: true, title: true, date: true, createdAt: true },
  }
  const [rows, questions, embedded, embeddedQuestions] = await Promise.all([
    prisma.quote.findMany({ omit: { embedding: true }, include: { note } }),
    prisma.question.findMany({
      where: { NOT: { kind: { startsWith: "not:" } } },
      omit: { embedding: true },
      include: {
        note,
        replies: { omit: { embedding: true }, include: { note } },
      },
    }),
    // which have an embedding (to be grouped by similarity)
    prisma.quote.findMany({
      where: { embedding: { not: null } },
      select: { id: true },
    }),
    prisma.question.findMany({
      where: { embedding: { not: null } },
      select: { id: true },
    }),
  ])
  const hasEmbedding = new Set([
    ...embedded.map((q) => q.id),
    ...embeddedQuestions.map((q) => `q-${q.id}`),
  ])

  const fromQuote = (q: (typeof rows)[number]): ThreadQuote => ({
    id: q.id,
    quote: q.quote,
    tags: [],
    noteId: q.note.id,
    noteTitle: q.note.title,
    date: q.note.date,
    embedding: [],
    kind: highlightType(q.category),
    addedAt: addedAt(q.createdAt, q.note.createdAt),
  })
  const fromQuestion = (q: (typeof questions)[number]): ThreadQuote => ({
    id: `q-${q.id}`,
    quote: q.text,
    tags: [],
    noteId: q.note.id,
    noteTitle: q.note.title,
    date: q.note.date,
    embedding: [],
    kind: "Question",
    href: `/notes/${q.note.id}`,
    addedAt: addedAt(q.createdAt, q.note.createdAt),
  })
  // a question already highlighted takes part as that highlight
  const byNote = new Map<string, string[]>()
  for (const r of rows) {
    const list = byNote.get(r.noteId)
    if (list) list.push(r.quote)
    else byNote.set(r.noteId, [r.quote])
  }
  const highlighted = (q: (typeof questions)[number]) =>
    (byNote.get(q.noteId) ?? []).some((quote) => quote.includes(q.text))

  // threads you arranged (and maybe named)
  const pinned = new Map<string, ThreadQuote[]>()
  const names = new Map<string, string>()
  const pin = (field: string | null, member: ThreadQuote) => {
    const t = parseThread(field)
    if (t.kind !== "pinned") return
    const list = pinned.get(t.id)
    if (list) list.push(member)
    else pinned.set(t.id, [member])
    if (t.name) names.set(t.id, t.name)
  }
  for (const r of rows) pin(r.thread, fromQuote(r))
  for (const q of questions) if (!highlighted(q)) pin(q.thread, fromQuestion(q))

  // A thread needs two passages, unless you starred it. One of yours down
  // to its last passage (and not starred) isn't a thread: that passage is
  // grouped automatically like any other.
  const starred = new Set(await getStarred(THREAD_STARS))
  const lone: ThreadQuote[] = []
  for (const [id, members] of pinned)
    if (members.length < 2 && !starred.has(id)) {
      lone.push(...members)
      pinned.delete(id)
    }

  // everything else, by similarity
  const free = [
    ...rows.filter((r) => !r.thread).map(fromQuote),
    ...questions.filter((q) => !q.thread && !highlighted(q)).map(fromQuestion),
    ...lone,
  ].filter((m) => hasEmbedding.has(m.id))
  const pairs = await cachedPairs(free)

  const ids = (t: Thread) =>
    t.members.map((m) => m.id).filter((id) => !id.startsWith("q-"))
  // the same at every level: threads you arranged, and questions' answers
  const arranged: ThreadView[] = [
    ...[...pinned].map(([id, members]) => {
      const t: Thread = {
        id,
        label: null,
        members: members.sort((a, b) => a.date.getTime() - b.date.getTime()),
      }
      const name = names.get(id)
      return {
        ...t,
        kind: "pinned" as const,
        title: name ?? knownTitle(ids(t)),
        named: Boolean(name),
      }
    }),
    ...questions
      .filter((q) => q.replies.length > 0)
      .map((q) => ({
        id: `qa-${q.id}`,
        label: null,
        kind: "qa" as const,
        title: q.text,
        named: false,
        questionId: q.id,
        members: [
          fromQuestion(q),
          ...q.replies
            .map((r) =>
              fromQuote({ ...r, note: r.note } as (typeof rows)[number]),
            )
            .sort((a, b) => a.date.getTime() - b.date.getTime()),
        ],
      })),
  ]
  const byLevel = {} as Record<L, ThreadView[]>
  for (const level of levels) {
    const auto = buildThreads(free, MATCH[level].threshold, pairs)
    const threads: ThreadView[] = [
      ...arranged,
      ...auto.map((t) => ({
        ...t,
        kind: "auto" as const,
        title: knownTitle(ids(t)),
        named: false,
      })),
    ]
    // most recently continued first: by the date of its latest entry. Ties
    // (threads ending on the same entry or day) go by the latest passage's
    // own id, not by kind or list order, so naming, starring or
    // categorising a thread never moves it.
    threads.sort(byLatest)
    byLevel[level] = threads
  }
  return {
    byLevel,
    missing: rows.filter((q) => !hasEmbedding.has(q.id)).length,
  }
}
