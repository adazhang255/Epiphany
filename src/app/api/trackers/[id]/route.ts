import { NextResponse } from "next/server"
import {
  cleanColor,
  cleanLegend,
  cleanRemap,
  cleanScale,
} from "@/features/trackers/legend"
import {
  deleteTracker,
  makeList,
  setListColor,
  setListOrder,
  updateTracker,
} from "@/features/trackers/trackers"

// PATCH { name?, list: true } makes it a list (each answered day kept as
// its answer's text);
// PATCH { name?, legend? | scale?, remap? } renames it or changes its
// answers or scale (days answered with something it no longer has are
// cleared). `remap` carries days over to new answers ({ old: new | null }),
// as when answers become a scale or a scale becomes answers;
// PATCH { answerColor: { answer, color } } chooses a list answer's colour
// (color null: its own again);
// PATCH { listOrder: "date" | "color" } keeps a list's days in that order;
// DELETE removes it and its marks.
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  // a list's order
  if (body?.listOrder === "date" || body?.listOrder === "color") {
    try {
      await setListOrder(id, body.listOrder)
      return NextResponse.json({ ok: true })
    } catch (e) {
      return e instanceof RangeError
        ? NextResponse.json({ error: e.message }, { status: 400 })
        : NextResponse.json({ error: "Tracker not found" }, { status: 404 })
    }
  }
  // a list answer's colour
  if (body?.answerColor && typeof body.answerColor === "object") {
    const { answer, color } = body.answerColor
    const clean = color === null ? null : cleanColor(color)
    if (typeof answer !== "string" || (color !== null && !clean))
      return NextResponse.json(
        { error: "That isn't a colour for an answer." },
        { status: 400 },
      )
    try {
      const colors = await setListColor(id, answer, clean)
      return NextResponse.json({ ok: true, colors })
    } catch (e) {
      return e instanceof RangeError
        ? NextResponse.json({ error: e.message }, { status: 400 })
        : NextResponse.json({ error: "Tracker not found" }, { status: 404 })
    }
  }
  // { list: true }: it becomes a list, each answered day kept as text
  if (body?.list === true) {
    try {
      await makeList(id)
      if (typeof body?.name === "string")
        await updateTracker(id, { name: body.name })
    } catch {
      return NextResponse.json({ error: "Tracker not found" }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  }
  const legend =
    body?.legend !== undefined ? cleanLegend(body.legend) : undefined
  if (legend && legend.length < 2)
    return NextResponse.json(
      { error: "A tracker needs at least two answers." },
      { status: 400 },
    )
  const scale = body?.scale !== undefined ? cleanScale(body.scale) : undefined
  if (scale === null)
    return NextResponse.json(
      { error: "A scale needs a lowest number below its highest." },
      { status: 400 },
    )
  try {
    await updateTracker(id, {
      name: typeof body?.name === "string" ? body.name : undefined,
      kind: scale ? { scale } : legend ? { legend } : undefined,
      remap: cleanRemap(body?.remap) ?? undefined,
    })
  } catch {
    return NextResponse.json({ error: "Tracker not found" }, { status: 404 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const undo = await deleteTracker(id)
    return NextResponse.json({ ok: true, undo })
  } catch {
    return NextResponse.json({ error: "Tracker not found" }, { status: 404 })
  }
}
