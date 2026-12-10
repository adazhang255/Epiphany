import { describe, expect, it } from "vitest"
import { addedAt, grownThreads, newThreads } from "@/features/threads/grew"

const d = (s: string) => new Date(s)

describe("addedAt", () => {
  it("is when it was found, for fresh writing", () => {
    expect(addedAt(d("2026-05-02"), d("2026-05-01"))).toEqual(d("2026-05-02"))
  })
  it("is when the entry was written, for highlights found again later", () => {
    expect(addedAt(d("2026-05-20"), d("2025-01-01"))).toEqual(d("2025-01-01"))
  })
})

describe("grownThreads", () => {
  const since = d("2026-05-10").getTime()
  const m = (id: string, at: string) => ({ id, addedAt: d(at) })
  it("finds threads seen before with passages added since", () => {
    const grown = grownThreads(
      [
        { id: "a", members: [m("1", "2026-05-01"), m("2", "2026-05-12")] },
        // nothing new
        { id: "b", members: [m("3", "2026-05-01"), m("4", "2026-05-02")] },
        // all new: not seen before, so it didn't grow
        { id: "c", members: [m("5", "2026-05-11"), m("6", "2026-05-12")] },
      ],
      since,
    )
    expect([...grown]).toEqual([["a", ["2"]]])
  })
  it("reads dates sent as text", () => {
    const grown = grownThreads(
      [
        {
          id: "a",
          members: [
            { id: "1", addedAt: "2026-05-01T00:00:00.000Z" },
            { id: "2", addedAt: "2026-05-12T00:00:00.000Z" },
          ],
        },
      ],
      since,
    )
    expect(grown.get("a")).toEqual(["2"])
  })
})

describe("newThreads", () => {
  const since = d("2026-05-10").getTime()
  const m = (id: string, at: string) => ({ id, addedAt: d(at) })
  it("finds threads the app found since, made only of new passages", () => {
    const fresh = newThreads(
      [
        {
          id: "new",
          kind: "auto",
          members: [m("a", "2026-05-11"), m("b", "2026-05-12")],
        },
        {
          id: "grew",
          kind: "auto",
          members: [m("c", "2026-05-01"), m("d", "2026-05-12")],
        },
        {
          id: "old",
          kind: "auto",
          members: [m("e", "2026-05-01"), m("f", "2026-05-02")],
        },
        // one you started yourself: you already know about it
        {
          id: "mine",
          kind: "pinned",
          members: [m("g", "2026-05-11"), m("h", "2026-05-12")],
        },
      ],
      since,
    )
    expect([...fresh]).toEqual(["new"])
  })
})
