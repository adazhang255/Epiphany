import { StatsTabs } from "@/components/TimelineTabs"
import { AnalyzeAllButton } from "@/components/AnalyzeAllButton"
import { ReanalyzeAllButton } from "@/components/ReanalyzeAllButton"
import { PinnedCharts } from "@/components/PinnedCharts"
import { parseSpec } from "@/features/insights/spec"
import {
  getSavedCharts,
  getTimeline,
} from "@/features/notes/services/notes.service"
import { ClassifyButton } from "@/components/ClassifyButton"
import { OnThisDayToday } from "@/components/OnThisDayToday"
import { WriterProfile } from "@/components/WriterProfile"
import { YearInReview } from "@/components/YearInReview"
import { yearReviews } from "@/features/insights/yearReview"
import { getThreads } from "@/features/threads/build"
import {
  readProfile,
  startMonthlyProfile,
  writeProfile,
} from "@/features/profile/profile"
import { PUBLIC_SITE } from "@/lib/site-mode"
import { CategoryLanes } from "@/components/CategoryLanes"
import { DayHeatmap } from "@/components/DayHeatmap"
import { writingDays } from "@/features/insights/writingDays"
import { getInsightsDataset } from "@/features/insights/dataset"
import { categoryColor, categoryGlyph } from "@/features/notes/lib/topics"
import { tint } from "@/features/notes/lib/ranges"

export const dynamic = "force-dynamic"

export default async function StatsPage() {
  const [notes, charts, memories, profile, threads] = await Promise.all([
    getInsightsDataset(),
    getSavedCharts(),
    getTimeline(),
    // the public site's is written from its public entries as it's built
    PUBLIC_SITE
      ? writeProfile({ save: false }).catch(() => null)
      : readProfile(),
    getThreads("related").then((t) => t.threads),
  ])
  const years = yearReviews(memories, threads)
  // a month old, and you've written since: rewritten in the background
  const profileJob = PUBLIC_SITE ? null : await startMonthlyProfile(profile)
  const pinned = charts.flatMap((chart) => {
    try {
      return [{ id: chart.id, spec: parseSpec(JSON.parse(chart.spec)) }]
    } catch {
      return []
    }
  })

  const { days, categoryTotals } = writingDays(notes)

  const topCategory = [...categoryTotals.entries()].sort(
    (a, b) => b[1] - a[1],
  )[0]?.[0]
  // each its own colour (the tracker palette's)
  const tiles = [
    { label: "Entries", value: notes.length, color: "#e8c27a" },
    {
      label: "Highlights",
      value: notes.reduce((n, note) => n + note.quotes.length, 0),
      color: "#e87a8c",
    },
    {
      label: "Days written",
      value: Object.keys(days).length,
      color: "#7ae8b4",
    },
    {
      label: "Words",
      value: notes.reduce((n, note) => n + note.words, 0).toLocaleString(),
      color: "#7aa2e8",
    },
  ]
  const top = topCategory ? categoryColor(topCategory) : "#b47ae8"
  // a tile in its colour: tinted, with a glow in the corner
  const tileStyle = (color: string) => ({
    background: `radial-gradient(120% 90% at 0% 0%, ${tint(color, 0.22)}, ${tint(color, 0.06)} 60%, transparent), ${tint(color, 0.04)}`,
    borderColor: tint(color, 0.35),
  })
  const unanalyzed = notes.filter((n) => n.topics.length === 0).map((n) => n.id)

  return (
    <div>
      <StatsTabs />
      <div className="space-y-10 pt-10">
        <header>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
            Statistics
          </p>
          <h1 className="mt-2 font-serif text-4xl text-ink sm:text-5xl">
            Your writing, measured
          </h1>
        </header>

        <dl className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {tiles.map((tile) => (
            <div
              key={tile.label}
              className="flex min-h-36 flex-col justify-between rounded-2xl border p-5 sm:p-6"
              style={tileStyle(tile.color)}
            >
              <dt
                className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest"
                style={{ color: tile.color }}
              >
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: tile.color }}
                />
                {tile.label}
              </dt>
              <dd className="mt-4 font-serif text-4xl leading-none text-ink sm:text-5xl">
                {tile.value}
              </dd>
            </div>
          ))}
          <div
            className="col-span-2 flex min-h-36 flex-col justify-between rounded-2xl border p-5 sm:p-6 md:col-span-1"
            style={tileStyle(top)}
          >
            <dt
              className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest"
              style={{ color: top }}
            >
              <span
                aria-hidden
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: top }}
              />
              Most common highlight
            </dt>
            <dd className="mt-4 flex items-center gap-2 font-serif text-3xl leading-none text-ink">
              {topCategory ? (
                <>
                  {categoryGlyph(topCategory)} {topCategory}
                </>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>

        <div className="space-y-3">
          <AnalyzeAllButton noteIds={unanalyzed} />
          <ReanalyzeAllButton noteIds={notes.map((n) => n.id)} />
          <ClassifyButton
            missing={notes.filter((n) => n.sentiment === null).length}
          />
        </div>

        <WriterProfile saved={profile} job={profileJob} />

        <YearInReview years={years} />

        <OnThisDayToday
          notes={memories.map((n) => ({
            id: n.id,
            title: n.title,
            date: n.date,
            createdAt: n.createdAt,
            content: n.content,
            ownCategory: n.ownCategory,
            quotes: n.quotes.map((q) => ({
              id: q.id,
              quote: q.quote,
              category: q.category,
            })),
          }))}
          className=""
          moreHref="/on-this-day"
          showEmpty
        />

        <DayHeatmap days={days} />

        <CategoryLanes
          today={new Date().toISOString()}
          entries={notes.map((n) => ({
            id: n.id,
            title: n.title,
            date: n.date,
            category: n.purposes[0] ?? null,
            sentiment: n.sentiment,
          }))}
        />

        <PinnedCharts saved={pinned} notes={notes} />
      </div>
    </div>
  )
}
