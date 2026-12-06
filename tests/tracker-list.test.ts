import { describe, expect, it } from "vitest"
import {
  cleanListAnswer,
  parseLegend,
  storeLegend,
  trackerAnswer,
} from "@/features/trackers/legend"

describe("list trackers", () => {
  it("are stored and read back as a list, with no set answers", () => {
    const stored = storeLegend({ list: true })
    expect(parseLegend(stored)).toEqual({ legend: [], scale: null, list: true, colors: {}, order: "date" })
  })

  it("leave answers and scales as they were", () => {
    const answers = storeLegend({
      legend: [{ key: "a-0", label: "Good", color: "#5598e7" }],
    })
    expect(parseLegend(answers).list).toBe(false)
    expect(parseLegend(answers).legend).toHaveLength(1)
  })

  it("answer with whatever was written, tidied", () => {
    expect(cleanListAnswer("  The   Overstory \n ch. 3 ")).toBe(
      "The Overstory ch. 3",
    )
    expect(cleanListAnswer("   ")).toBeNull()
    expect(cleanListAnswer("x".repeat(500))).toHaveLength(200)
    const t = { legend: [], scale: null, list: true }
    expect(trackerAnswer(t, "Mary Oliver")?.label).toBe("Mary Oliver")
  })
})

describe("list colours", () => {
  it("are the same for the same answer, whatever the case or punctuation", async () => {
    const { listColor } = await import("@/features/trackers/legend")
    const marks = { "2026-11-01": "The Overstory", "2026-11-02": "Poems" }
    expect(listColor(marks, "the overstory!")).toBe(
      listColor(marks, "The Overstory"),
    )
  })
  it("give answers next to each other clearly different colours", async () => {
    const { listColors, colorHue } = await import("@/features/trackers/legend")
    const marks = Object.fromEntries(
      ["A", "B", "C", "D", "E", "F"].map((t, i) => [`2026-11-0${i + 1}`, t]),
    )
    const hues = [...listColors(marks).values()].map(colorHue)
    for (let i = 1; i < hues.length; i++) {
      const d = Math.abs(hues[i] - hues[i - 1]) % 360
      expect(Math.min(d, 360 - d)).toBeGreaterThan(90)
    }
  })
})

describe("a list's chosen colours", () => {
  it("are kept with the list, and used for every day with that answer", async () => {
    const { parseLegend, storeLegend, listColor, cleanListColors } =
      await import("@/features/trackers/legend")
    const colors = cleanListColors({ "The Hobbit": "#AA0000", bad: "red" })
    expect(colors).toEqual({ "the hobbit": "#aa0000" })
    expect(parseLegend(storeLegend({ list: true, colors })).colors).toEqual(
      colors,
    )
    const marks = { "2026-01-01": "The Hobbit", "2026-01-02": "Dune" }
    expect(listColor(marks, "the hobbit!", colors)).toBe("#aa0000")
    expect(listColor(marks, "Dune", colors)).toBe(listColor(marks, "Dune"))
  })
})

describe("a list's order", () => {
  it("is kept with the list, alongside its colours", async () => {
    const { parseLegend, storeLegend } = await import(
      "@/features/trackers/legend"
    )
    const kept = parseLegend(
      storeLegend({ list: true, colors: { dune: "#aa3355" }, order: "color" }),
    )
    expect(kept.order).toBe("color")
    expect(kept.colors).toEqual({ dune: "#aa3355" })
    // newest first unless you chose otherwise
    expect(parseLegend(storeLegend({ list: true })).order).toBe("date")
    expect(parseLegend('{"list":true,"order":"nonsense"}').order).toBe("date")
  })
})
