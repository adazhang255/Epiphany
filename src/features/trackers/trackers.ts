import { offerUndo } from "@/features/undo/undo"
import { prisma } from "@/lib/prisma"
import {
  chatJSON,
  pickAskModel,
} from "@/features/notes/services/ollama.service"
import {
  cleanLegend,
  cleanListAnswer,
  formatScale,
  PALETTE,
  parseLegend,
  sameAnswer,
  type ListOrder,
  scaleColors,
  scaleValue,
  storeLegend,
  trackerAnswer,
  type LegendItem,
  type Scale,
} from "@/features/trackers/legend"

// Trackers: day-by-day questions you answer yourself on Stats → Trackers
// ("How am I feeling?"), apart from your entries. Ask and the writer profile
// read them as context (see trackerContext).

export type TrackerView = {
  id: string
  name: string
  // set answers to pick from; or, for a scale, none
  legend: LegendItem[]
  // a scale: any number in a range, instead of answers
  scale: Scale | null
  // a list: each day's answer is whatever you wrote (no set answers)
  list: boolean
  // a list's chosen colours ({ answer, as sameAnswer gives it: #rrggbb })
  colors?: Record<string, string>
  // a list's days: newest first, or by colour
  order?: ListOrder
  // YYYY-MM-DD → legend key (or, for a scale, the number; for a list, the
  // text)
  marks: Record<string, string>
}

// what a tracker is answered with: set answers, a scale, or anything you
// write (a list)
export type TrackerKind =
  | { legend: LegendItem[] }
  | { scale: Scale }
  | { list: true }

// whether a day's stored answer is one the tracker still has
function fits(kind: TrackerKind, value: string) {
  if ("list" in kind) return cleanListAnswer(value) !== null
  return "scale" in kind
    ? scaleValue(kind.scale, value) !== null
    : kind.legend.some((l) => l.key === value)
}

// null when the database doesn't have the tracker tables yet (run
// `npm run db:push` once)
export async function listTrackers(): Promise<TrackerView[] | null> {
  try {
    const trackers = await prisma.tracker.findMany({
      orderBy: { createdAt: "asc" },
      include: { marks: { select: { day: true, value: true } } },
    })
    return trackers.map((t) => ({
      id: t.id,
      name: t.name,
      ...parseLegend(t.legend),
      marks: Object.fromEntries(t.marks.map((m) => [m.day, m.value])),
    }))
  } catch {
    return null
  }
}

export async function createTracker(name: string, kind: TrackerKind) {
  return prisma.tracker.create({
    data: { name: name.trim().slice(0, 120), legend: storeLegend(kind) },
  })
}

export async function updateTracker(
  id: string,
  change: {
    name?: string
    kind?: TrackerKind
    // days' answers to change first ({ old: new }, null clears the day)
    remap?: Record<string, string | null>
  },
) {
  const tracker = await prisma.tracker.update({
    where: { id },
    data: {
      ...(change.name ? { name: change.name.trim().slice(0, 120) } : {}),
      ...(change.kind ? { legend: storeLegend(change.kind) } : {}),
    },
  })
  const remap = change.remap
  if (remap) {
    const marks = await prisma.trackerMark.findMany({
      where: { trackerId: id },
      select: { id: true, value: true },
    })
    const changing = marks.filter((m) => Object.hasOwn(remap, m.value))
    await prisma.$transaction(
      changing.map((m) =>
        remap[m.value] === null
          ? prisma.trackerMark.delete({ where: { id: m.id } })
          : prisma.trackerMark.update({
              where: { id: m.id },
              data: { value: remap[m.value]! },
            }),
      ),
    )
  }
  // days answered with something it no longer has (an answer taken out, a
  // number past the scale's new ends) are cleared
  const kind = change.kind
  if (kind) {
    const marks = await prisma.trackerMark.findMany({
      where: { trackerId: id },
      select: { id: true, value: true },
    })
    const gone = marks.filter((m) => !fits(kind, m.value)).map((m) => m.id)
    if (gone.length)
      await prisma.trackerMark.deleteMany({ where: { id: { in: gone } } })
  }
  return tracker
}

// Make a tracker a list: each answered day keeps its answer, as text (an
// answer's name, or a scale's number with its unit). Nothing is cleared.
export async function makeList(id: string) {
  const tracker = await prisma.tracker.findUniqueOrThrow({
    where: { id },
    include: { marks: { select: { value: true } } },
  })
  const now = parseLegend(tracker.legend)
  if (now.list) return
  const remap: Record<string, string | null> = {}
  for (const { value } of tracker.marks)
    // (one it doesn't recognise stays as it was written: nothing is lost)
    remap[value] = trackerAnswer(now, value)?.label ?? value
  await updateTracker(id, { kind: { list: true }, remap })
}

// Choose the colour of one of a list's answers (every day with it), or
// null to give it back its own. Gives the list's chosen colours.
export async function setListColor(
  id: string,
  answer: string,
  color: string | null,
) {
  const tracker = await prisma.tracker.findUniqueOrThrow({
    where: { id },
    select: { legend: true },
  })
  const now = parseLegend(tracker.legend)
  if (!now.list)
    throw new RangeError("Only a list's answers have colours to choose")
  const key = sameAnswer(answer)
  if (!key) throw new RangeError("Which answer?")
  const colors = { ...now.colors }
  if (color) colors[key] = color
  else delete colors[key]
  await prisma.tracker.update({
    where: { id },
    data: { legend: storeLegend({ list: true, colors, order: now.order }) },
  })
  return colors
}

// Keep a list's days newest first, or by colour
export async function setListOrder(id: string, order: ListOrder) {
  const tracker = await prisma.tracker.findUniqueOrThrow({
    where: { id },
    select: { legend: true },
  })
  const now = parseLegend(tracker.legend)
  if (!now.list) throw new RangeError("Only a list can be sorted")
  await prisma.tracker.update({
    where: { id },
    data: {
      legend: storeLegend({ list: true, colors: now.colors, order }),
    },
  })
}

// Delete a tracker and its answers. Gives a token to undo it.
export async function deleteTracker(id: string) {
  const tracker = await prisma.tracker.findUniqueOrThrow({
    where: { id },
    include: { marks: true },
  })
  await prisma.tracker.delete({ where: { id } })
  const { marks, ...own } = tracker
  return offerUndo("Tracker deleted", () =>
    prisma.$transaction([
      prisma.tracker.create({ data: own }),
      prisma.trackerMark.createMany({ data: marks }),
    ]),
  )
}

// mark a day (or clear it with null)
export async function setMark(
  trackerId: string,
  day: string,
  value: string | null,
) {
  if (value === null) {
    await prisma.trackerMark.deleteMany({ where: { trackerId, day } })
    return
  }
  // a scale's answer: a number within it, on its steps
  const tracker = await prisma.tracker.findUniqueOrThrow({
    where: { id: trackerId },
    select: { legend: true },
  })
  const { scale, list, legend } = parseLegend(tracker.legend)
  if (list) {
    const text = cleanListAnswer(value)
    if (!text) throw new RangeError("Write something for that day")
    value = text
  } else if (scale) {
    const n = scaleValue(scale, value)
    if (n === null) throw new RangeError("Not a number on this scale")
    value = String(n)
  } else if (!legend.some((l) => l.key === value))
    throw new RangeError("Not one of this tracker's answers")
  await prisma.trackerMark.upsert({
    where: { trackerId_day: { trackerId, day } },
    create: { trackerId, day, value },
    update: { value },
  })
}

// ---- a legend suggested by the local model --------------------------------

const SUGGEST = `Someone wants to track something about each day of their life in a journal app, by picking one answer per day. Suggest the answers for their tracker.
- If it's a scale (how good, how much, how often…), give 3 to 5 answers in order from the lowest/worst to the highest/best, and set kind to "scale".
- If the answers are kinds of things (what did I do, where was I…), give 3 to 7 short, distinct answers, and set kind to "categories".
Answers are 1 to 3 words each, plain and everyday, no numbers or emoji.`
const suggestSchema = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["scale", "categories"] },
    answers: { type: "array", items: { type: "string" } },
  },
  required: ["kind", "answers"],
}

export async function suggestLegend(question: string): Promise<LegendItem[]> {
  const reply = await chatJSON<{ kind: string; answers: unknown }>(
    SUGGEST,
    question,
    suggestSchema,
    { model: await pickAskModel(), temperature: 0.2 },
  )
  const items = cleanLegend(reply.answers)
  const colors =
    reply.kind === "scale"
      ? scaleColors(items.length)
      : items.map((_, i) => PALETTE[i % PALETTE.length])
  return items.map((item, i) => ({
    ...item,
    label: item.label.charAt(0).toUpperCase() + item.label.slice(1),
    color: colors[i],
  }))
}

// ---- what Ask and the profile read ---------------------------------------

// The trackers as plain text, most recent days first: "How am I feeling?
// (answers: Low, Okay, Good) 2026-10-18: Good; 2026-10-17: Okay …", or for
// a scale "Sleep (a number from 0 hours to 12 hours) 2026-10-18: 7.5 hours". Only
// days from `since` (YYYY-MM-DD) on, if given; at most `most` days each.
export async function trackerContext({
  since,
  most = 120,
}: { since?: string; most?: number } = {}) {
  const trackers = await listTrackers()
  if (!trackers?.length) return ""
  return trackers
    .map((t) => {
      const scale = t.scale
      const label = new Map(t.legend.map((l) => [l.key, l.label]))
      const answer = (value: string) => {
        if (t.list) return value
        if (!scale) return label.get(value)
        const n = scaleValue(scale, value)
        return n === null ? undefined : formatScale(scale, n)
      }
      const days = Object.entries(t.marks)
        .filter(([day, value]) => answer(value) && (!since || day >= since))
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .slice(0, most)
      if (!days.length) return ""
      const ends = (n: number, end: { label: string }) =>
        `${formatScale(scale!, n)}${end.label ? ` = ${end.label}` : ""}`
      const about = t.list
        ? "written in each day"
        : scale
          ? `a number from ${ends(scale.min, scale.low)} to ${ends(scale.max, scale.high)}`
          : `answers: ${t.legend.map((l) => l.label).join(", ")}`
      return `"${t.name}" (${about})\n${days
        .map(([day, value]) => `${day}: ${answer(value)}`)
        .join("; ")}`
    })
    .filter(Boolean)
    .join("\n\n")
}
