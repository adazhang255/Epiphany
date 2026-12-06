// A tracker's legend: the answers you can give for a day, in order (for a
// scale, low to high). Shared by the server and the browser.

export type LegendItem = { key: string; label: string; color: string }

// colours to pick from: a scale (low red to high blue, like tone), then
// distinct ones for answers that aren't a scale
export const SCALE_COLORS = [
  "#e66767",
  "#c98a52",
  "#8a8a82",
  "#5c8fc7",
  "#5598e7",
]
export const PALETTE = [
  "#e8c27a",
  "#7aa2e8",
  "#e87a8c",
  "#7ae8b4",
  "#b47ae8",
  "#e8a07a",
  "#7ad8e8",
  "#c8e87a",
  "#8a8a82",
]

// n colours spread along the scale (2 → the ends, 5 → all of them)
export function scaleColors(n: number) {
  if (n <= 1) return [SCALE_COLORS[2]]
  return Array.from({ length: n }, (_, i) => {
    const at = (i / (n - 1)) * (SCALE_COLORS.length - 1)
    return SCALE_COLORS[Math.round(at)]
  })
}

const slug = (label: string, i: number) =>
  `${
    label
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "item"
  }-${i}`

// anything (a request, saved JSON, the model's answer) into 1–9 clean items
export function cleanLegend(raw: unknown): LegendItem[] {
  const list = Array.isArray(raw) ? raw : []
  const seen = new Set<string>()
  const out: LegendItem[] = []
  for (const item of list) {
    const label = String((item as { label?: unknown })?.label ?? item ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40)
    if (!label || seen.has(label.toLowerCase())) continue
    seen.add(label.toLowerCase())
    const color = String((item as { color?: unknown })?.color ?? "")
    const key = String((item as { key?: unknown })?.key ?? "").slice(0, 40)
    out.push({
      key: key || slug(label, out.length),
      label,
      color: /^#[0-9a-f]{6}$/i.test(color)
        ? color
        : PALETTE[out.length % PALETTE.length],
    })
    if (out.length === 9) break
  }
  return out
}

// Grey, for answers like "none" or "skipped": a band at the slider's end,
// past the hues (anything from GREY_FROM up).
export const GREY = "#8a8a82"
export const GREY_FROM = 360
export const SLIDER_MAX = 389

// A colour from the slider: a hue (0–359), always at the same saturation and
// lightness, so every answer reads well on the dark page; or grey, past them.
export function hueColor(hue: number) {
  if (hue >= GREY_FROM) return GREY
  const s = 0.62
  const l = 0.62
  const k = (n: number) => (n + hue / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  const hex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, "0")
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`
}

// where a colour sits on the slider (its hue)
export function colorHue(color: string) {
  const m = color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
  if (!m) return 0
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  // a grey (or nearly): in the grey band
  if (d < 0.08) return Math.round((GREY_FROM + SLIDER_MAX) / 2)
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return Math.round((h * 60 + 360) % 360)
}

// ---- a scale: any number in a range, instead of set answers ---------------
// ("How many hours did I sleep?" 0–12, "How was today?" 1–10). Each end has
// a label and a colour; a day's colour is part way between them. Or the
// colours are all one colour (the high end's), from faint to full or from
// light to dark.

export type ScaleEnd = { label: string; color: string }
export type ScaleStyle = "blend" | "fade" | "shade"
export const SCALE_STYLES: [ScaleStyle, string][] = [
  ["blend", "Two colours"],
  ["fade", "Faint to full"],
  ["shade", "Light to dark"],
]
export type Scale = {
  min: number
  max: number
  step: number // 0: any number in the range (kept to 2 decimals)
  unit: string
  low: ScaleEnd
  high: ScaleEnd
  style: ScaleStyle
}

export const DEFAULT_SCALE: Scale = {
  min: 1,
  max: 10,
  step: 0,
  unit: "",
  low: { label: "Low", color: SCALE_COLORS[0] },
  high: { label: "High", color: SCALE_COLORS[4] },
  style: "blend",
}

const finite = (v: unknown, fallback: number) => {
  const n = typeof v === "string" && v.trim() === "" ? NaN : Number(v)
  return Number.isFinite(n) ? n : fallback
}
const hexOr = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback
const end = (raw: unknown, fallback: ScaleEnd): ScaleEnd => {
  const r = (raw ?? {}) as Partial<ScaleEnd>
  return {
    label: String(r.label ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40),
    color: hexOr(r.color, fallback.color),
  }
}

// anything (a request, saved JSON) into a usable scale, or null if its ends
// don't make a range
export function cleanScale(raw: unknown): Scale | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const min = finite(r.min, NaN)
  const max = finite(r.max, NaN)
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null
  let step = Math.abs(finite(r.step, 1))
  if (step > max - min) step = max - min
  return {
    min,
    max,
    step,
    unit: String(r.unit ?? "")
      .trim()
      .slice(0, 20),
    low: end(r.low, DEFAULT_SCALE.low),
    high: end(r.high, DEFAULT_SCALE.high),
    style: SCALE_STYLES.some(([s]) => s === r.style)
      ? (r.style as ScaleStyle)
      : "blend",
  }
}

// any value: this many decimals at most
const ANY_DECIMALS = 2

// how many decimals a scale's numbers need (from its step and ends)
const decimals = (scale: Scale) =>
  scale.step
    ? Math.min(
        4,
        Math.max(
          ...[scale.step, scale.min].map(
            (n) => (String(n).split(".")[1] ?? "").length,
          ),
        ),
      )
    : ANY_DECIMALS

// a day's answer (as stored, or typed) on the scale: within its ends, on its
// steps (if it has them); null if it isn't a number in range
export function scaleValue(scale: Scale, raw: unknown): number | null {
  const n = finite(raw, NaN)
  if (!Number.isFinite(n) || n < scale.min || n > scale.max) return null
  if (!scale.step) return Number(n.toFixed(ANY_DECIMALS))
  const stepped =
    scale.min + Math.round((n - scale.min) / scale.step) * scale.step
  return Number(Math.min(scale.max, stepped).toFixed(decimals(scale)))
}

// "7.5 hours"
export function formatScale(scale: Scale, value: number) {
  const fixed = value.toFixed(decimals(scale))
  // 7.50 → 7.5, 8.0 → 8 (but 10 stays 10)
  const n = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed
  return scale.unit ? `${n} ${scale.unit}` : n
}

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

// part way (t, 0–1) from one colour to another
function mix(from: string, to: string, t: number) {
  const a = rgb(from)
  const b = rgb(to)
  return `#${a
    .map((x, i) =>
      Math.round(x + (b[i] - x) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`
}

// the page's panels, which a faint colour fades into (so it reads as see-
// through there, and stays a plain colour everywhere it's used)
const PANEL = "#161617"

// the colour, all its hue taken out (the same lightness, in grey)
function grey(hex: string) {
  const [r, g, b] = rgb(hex)
  const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b)
    .toString(16)
    .padStart(2, "0")
  return `#${l}${l}${l}`
}

// the scale's colour part way (t, 0–1) from its low end to its high end.
// The one-colour styles change a lot across the range, so low and high days
// look clearly different: "fade" starts grey and nearly see-through and
// gains colour and strength as it rises; "shade" runs from nearly white
// through the full colour to nearly black.
function scaleAt(scale: Scale, t: number) {
  const color = scale.high.color
  if (scale.style === "fade")
    return mix(mix(grey(color), color, t), PANEL, 0.9 * (1 - t))
  if (scale.style === "shade") {
    const light = mix(color, "#ffffff", 0.82)
    const dark = mix(color, "#000000", 0.72)
    return t < 0.5 ? mix(light, color, t * 2) : mix(color, dark, t * 2 - 1)
  }
  return mix(scale.low.color, color, t)
}

// the colours at the scale's two ends
export function scaleEnds(scale: Scale): [string, string] {
  return [scaleAt(scale, 0), scaleAt(scale, 1)]
}

// a value's colour, by where it falls between the scale's ends
export function scaleColor(scale: Scale, value: number) {
  const t = Math.max(
    0,
    Math.min(1, (value - scale.min) / (scale.max - scale.min)),
  )
  return scaleAt(scale, t)
}

// the scale as a CSS gradient, low to high (in steps, since a one-colour
// scale doesn't run straight from one end to the other)
export function scaleGradient(scale: Scale) {
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => scaleAt(scale, t))
  return `linear-gradient(to right, ${stops.join(", ")})`
}

// A day's answer to a tracker, as shown: its label and colour (an answer's,
// or the number on a scale); null if it has none, or none that fits.
// ---- a list: whatever you write each day ----------------------------------
// ("What did I read?", "Who did I see?"): no set answers to pick from, so
// nothing has to repeat. Each day's answer is its own short text.

export const LIST_COLOR = "#e8c27a"
export const LIST_MAX = 200

// The same answer, case and punctuation aside ("The Overstory" and "the
// overstory!" are one answer)
export const sameAnswer = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

// A list's colours: each different answer its own, in the order you first
// wrote them, each a wide step round the colour wheel from the one before
// (so answers near each other in time look clearly different). The same
// answer is always the same colour: in the year grid, the list, the
// notebook and on the home page.
const listColorCache = new WeakMap<object, Map<string, string>>()
export function listColors(marks: Record<string, string>) {
  const cached = listColorCache.get(marks)
  if (cached) return cached
  const colors = new Map<string, string>()
  for (const [, text] of Object.entries(marks).sort((a, b) =>
    a[0] < b[0] ? -1 : 1,
  )) {
    const key = sameAnswer(text)
    if (!colors.has(key))
      colors.set(key, hueColor(Math.round((30 + colors.size * 137.5) % 360)))
  }
  listColorCache.set(marks, colors)
  return colors
}

// one answer's colour in a list: the one you chose for it, if you did;
// otherwise its own (one not written yet: the next one's)
export function listColor(
  marks: Record<string, string>,
  text: string,
  chosen?: Record<string, string>,
) {
  const colors = listColors(marks)
  const key = sameAnswer(text)
  return (
    chosen?.[key] ??
    colors.get(key) ??
    hueColor(Math.round((30 + colors.size * 137.5) % 360))
  )
}

// a day's written answer, tidied (null if there's nothing to it)
export function cleanListAnswer(value: unknown) {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LIST_MAX)
  return text || null
}

export function trackerAnswer(
  tracker: {
    legend: LegendItem[]
    scale: Scale | null
    list?: boolean
    marks?: Record<string, string>
    colors?: Record<string, string>
  },
  value: string | undefined,
): { key: string | null; label: string; color: string } | null {
  if (value === undefined) return null
  if (tracker.list)
    return {
      key: null,
      label: value,
      color: listColor(tracker.marks ?? {}, value, tracker.colors),
    }
  const scale = tracker.scale
  if (!scale) {
    const l = tracker.legend.find((x) => x.key === value)
    return l ? { key: l.key, label: l.label, color: l.color } : null
  }
  const n = scaleValue(scale, value)
  return n === null
    ? null
    : { key: null, label: formatScale(scale, n), color: scaleColor(scale, n) }
}

// a list's days: newest first, or by colour
export type ListOrder = "date" | "color"

// a colour as #rrggbb, or null if it isn't one
export const cleanColor = (value: unknown) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : null

// a list's chosen colours ({ answer, as sameAnswer gives it: #rrggbb })
export function cleanListColors(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const [answer, color] of Object.entries(raw).slice(0, 500)) {
    const key = sameAnswer(answer)
    const c = cleanColor(color)
    if (key && c) out[key] = c
  }
  return out
}

// What a tracker's stored `legend` holds: its answers (an array), its scale
// ({ scale }), or that it's a list ({ list: true, colors?, order? }: the
// colours you chose for some of its answers, and "color" if you sort its
// days by colour; the colours
// you chose for some of its answers).
export function parseLegend(json: string): {
  legend: LegendItem[]
  scale: Scale | null
  list: boolean
  colors?: Record<string, string>
  order?: ListOrder
} {
  try {
    const raw = JSON.parse(json)
    if (raw && !Array.isArray(raw) && typeof raw === "object") {
      if ((raw as { list?: unknown }).list === true)
        return {
          legend: [],
          scale: null,
          list: true,
          colors: cleanListColors((raw as { colors?: unknown }).colors),
          order:
            (raw as { order?: unknown }).order === "color" ? "color" : "date",
        }
      const scale = cleanScale((raw as { scale?: unknown }).scale)
      if (scale) return { legend: [], scale, list: false }
    }
    return { legend: cleanLegend(raw), scale: null, list: false }
  } catch {
    return { legend: [], scale: null, list: false }
  }
}

export const storeLegend = (
  kind:
    | { legend: LegendItem[] }
    | { scale: Scale }
    | { list: true; colors?: Record<string, string>; order?: ListOrder },
) =>
  JSON.stringify(
    "list" in kind
      ? {
          list: true,
          ...(kind.colors && Object.keys(kind.colors).length
            ? { colors: kind.colors }
            : {}),
          ...(kind.order === "color" ? { order: "color" } : {}),
        }
      : "scale" in kind
        ? { scale: kind.scale }
        : kind.legend,
  )

// ---- turning a scale into answers ------------------------------------------
// Each answer stands for some of the scale's numbers: one number each (a
// scale with a few steps), or a stretch of it. Days answered with a number
// get the answer it falls in.

export type ScaleGroup = LegendItem & {
  from: number
  to: number
  // `to` is in it too (always for the last, or a group of whole steps)
  closed: boolean
}

// the scale's steps, if it has a manageable number of them
function steps(scale: Scale) {
  if (!scale.step) return null
  const n = Math.round((scale.max - scale.min) / scale.step) + 1
  if (n > 1000) return null
  return Array.from(
    { length: n },
    (_, i) => scaleValue(scale, scale.min + i * scale.step) ?? scale.min,
  )
}

// the quick picks for a scale (the coloured squares to answer with): each
// step if there are 11 or fewer, otherwise 7 spread across it. Whole-number
// ends give whole-number picks (1, 3, 4, 6…, not 2.5).
export function scalePoints(scale: Scale) {
  const span = scale.max - scale.min
  const whole = Number.isInteger(scale.min) && Number.isInteger(scale.max)
  const steps = scale.step ? span / scale.step + 1 : 0
  const each = Boolean(steps && steps <= 11)
  const n = each ? Math.round(steps) : whole && span + 1 <= 11 ? span + 1 : 7
  const points = Array.from({ length: n }, (_, i) => {
    const at = scale.min + (span * i) / (n - 1)
    return scaleValue(scale, whole && !each ? Math.round(at) : at) ?? scale.min
  })
  return [...new Set(points)]
}

// how many answers a scale can become: one per step, if it has 9 or fewer
export function stepCount(scale: Scale) {
  const points = steps(scale)
  return points && points.length <= 9 ? points.length : null
}

// the scale in `count` answers, low to high, coloured as the scale colours
// them (so the grid looks the same after)
export function groupScale(scale: Scale, count: number): ScaleGroup[] {
  const points = steps(scale)
  const k = Math.max(1, Math.min(9, Math.round(count)))
  const label = (from: number, to: number) =>
    from === to
      ? formatScale(scale, from)
      : `${formatScale({ ...scale, unit: "" }, from)}–${formatScale(scale, to)}`
  const groups: Omit<ScaleGroup, "key" | "color">[] = []
  if (points && points.length >= k) {
    // whole steps in each, as evenly as they go
    for (let i = 0; i < k; i++) {
      const part = points.slice(
        Math.floor((i * points.length) / k),
        Math.floor(((i + 1) * points.length) / k),
      )
      const from = part[0]
      const to = part[part.length - 1]
      groups.push({ from, to, closed: true, label: label(from, to) })
    }
  } else {
    // any number: equal stretches, each up to (not including) the next.
    // Whole-number ends give whole-number edges (1–4, 4–6, 6–8, 8–10, not
    // 1–3.25…), as long as there are enough whole numbers to go round.
    const whole =
      Number.isInteger(scale.min) &&
      Number.isInteger(scale.max) &&
      scale.max - scale.min >= k
    const edge = (i: number) => {
      const at = scale.min + ((scale.max - scale.min) * i) / k
      return whole ? Math.round(at) : Number(at.toFixed(2))
    }
    for (let i = 0; i < k; i++) {
      const from = edge(i)
      const to = edge(i + 1)
      groups.push({ from, to, closed: i === k - 1, label: label(from, to) })
    }
  }
  return groups.map((g, i) => ({
    ...g,
    key: `range-${i}`,
    color: scaleColor(scale, (g.from + g.to) / 2),
  }))
}

// the group a number on the scale falls in
export function groupOf(groups: ScaleGroup[], n: number) {
  return groups.find(
    (g) => n >= g.from && (n < g.to || (g.closed && n === g.to)),
  )
}

// A change of what days are answered with (an old answer → its new one,
// or null to clear those days), from a request: kept to sensible sizes.
export function cleanRemap(raw: unknown): Record<string, string | null> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const out: Record<string, string | null> = {}
  for (const [from, to] of Object.entries(raw).slice(0, 5000)) {
    if (from.length > 40) continue
    out[from] = typeof to === "string" && to && to.length <= 40 ? to : null
  }
  return out
}
