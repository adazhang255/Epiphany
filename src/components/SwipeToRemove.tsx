"use client"

import { useEffect, useRef, useState } from "react"
import { TrashIcon } from "@/components/icons"
import { usePublicView } from "@/components/usePublicView"
import { useRemoveFromThread } from "@/components/RemoveFromThreadButton"
import type { ThreadRef } from "@/features/threads/membership"

// How far a passage slides to show its bin, and how far you swipe before it
// stays open.
const OPEN = 88
const SNAP = 44

// A passage in a thread you can swipe left (with a finger or pen) to
// show a bin; tap it to take the passage out of the thread (undoable).
// A swipe back, a tap elsewhere or Escape closes it.
function SwipeToRemoveInner({
  item,
  thread,
  children,
}: {
  item: string
  thread: ThreadRef
  children: React.ReactNode
}) {
  const { remove, busy, error } = useRemoveFromThread(item, thread)
  const [x, setX] = useState(0) // how far it's slid (0 to -OPEN)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; from: number } | null>(null)
  // a swipe is sideways: decided on the first few pixels of movement
  const sideways = useRef<boolean | null>(null)
  const moved = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const open = x <= -OPEN

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setX(0)
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setX(0)
    document.addEventListener("pointerdown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  function onPointerDown(e: React.PointerEvent) {
    // a finger or pen (a mouse drag still selects text; on a computer
    // the passage's bin shows on hover)
    if (e.pointerType === "mouse" || e.button !== 0) return
    start.current = { x: e.clientX, y: e.clientY, from: x }
    sideways.current = null
    moved.current = false
  }
  function onPointerMove(e: React.PointerEvent) {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (sideways.current === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      sideways.current = Math.abs(dx) > Math.abs(dy)
      if (sideways.current) {
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      }
    }
    if (!sideways.current) return
    moved.current = true
    setX(Math.max(-OPEN - 24, Math.min(0, s.from + dx)))
  }
  function onPointerUp() {
    if (sideways.current) setX((now) => (now < -SNAP ? -OPEN : 0))
    start.current = null
    sideways.current = null
    setDragging(false)
  }

  return (
    <div ref={box} className="relative overflow-hidden rounded-lg">
      {/* behind the passage: the bin */}
      <div
        className="absolute inset-y-0 right-0 flex items-center justify-end pr-3"
        style={{ width: OPEN + 24 }}
        aria-hidden={!open}
      >
        <button
          type="button"
          onClick={() => remove()}
          disabled={busy}
          tabIndex={open ? 0 : -1}
          aria-label="Remove from this thread"
          title={error ?? "Remove from this thread (undoable)"}
          className="flex h-11 w-16 flex-col items-center justify-center gap-0.5 rounded-lg bg-rose-400/90 text-[10px] font-medium text-stone-950 transition hover:bg-rose-400 disabled:opacity-50"
        >
          <TrashIcon />
          {busy ? "…" : "Remove"}
        </button>
      </div>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        // a swipe isn't a click: don't open the passage after one
        onClickCapture={(e) => {
          if (moved.current) {
            e.preventDefault()
            e.stopPropagation()
            moved.current = false
          }
        }}
        // up and down still scrolls the page; sideways is the swipe
        className="relative bg-panel [touch-action:pan-y]"
        style={{
          transform: `translateX(${x}px)`,
          transition: dragging ? "none" : "transform 180ms ease-out",
        }}
      >
        {children}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-rose-300">
          {error}
        </p>
      )}
    </div>
  )
}

// Edits your journal, so the public site shows the passage as it is.
export function SwipeToRemove(
  props: React.ComponentProps<typeof SwipeToRemoveInner> & {
    disabled?: boolean
  },
) {
  const readOnly = usePublicView()
  const { disabled, ...rest } = props
  if (readOnly || disabled) return <>{props.children}</>
  return <SwipeToRemoveInner {...rest} />
}
