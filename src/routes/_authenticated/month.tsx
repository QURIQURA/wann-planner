import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import {
  fetchTasks,
  fetchEvents,
  fetchExceptions,
  fetchCategories,
  fetchEventTypes,
  fetchMultipleTasks,
  effectiveOccurrencesOnDate,
  eventsOnDate,
  formatLocalDate,
  todayLocalStr,
  projectSpan,
  isMultiDayProject,
  shortTime,
  type Category,
} from "@/lib/wann-data";
import { resolveEventColor } from "@/lib/wann-events";
import { useChildcareSync } from "@/lib/use-childcare-sync";
import { carerName } from "@/lib/carer-names";
import { shiftsOnDate, type CareCarer } from "@/lib/hyatt-shifts";
import { careOnDate, layoutWeekBars, shortHourRange, type SpanItem } from "@/lib/month-schedule";
import { SHOPPING_TYPES } from "@/components/wann/TaskForm";

/** Same colours as the Daily timeline. */
const CARE_COLORS: Record<Exclude<CareCarer, "Unassigned">, string> = {
  Youn: "#E9B46A",
  Lach: "#79ACD0",
  Childcare: "#A6B99A",
  Shared: "#C9B4D9",
};
const HYATT_COLOR = "#3070C7";
const BAR_H = 16;

export const Route = createFileRoute("/_authenticated/month")({
  component: MonthPage,
  head: () => ({
    meta: [
      { title: "Month · WANN Weekly OS" },
      {
        name: "description",
        content:
          "A Notion-style month grid of care, shifts, projects, tasks and events, separate from the daily This Week view.",
      },
    ],
  }),
});

/**
 * Dedicated scheduler month view (item #4 from the backlog) — a plain
 * calendar grid, no photos. Shows everything dated: care + Hyatt shifts,
 * projects and shopping ranges (bars), events and tasks (Issue #58).
 * Distinct from:
 *  - MonthlySummaryPanel (completion-rate stats, not a calendar)
 *  - Diary's MonthView (photo/journal archive)
 * Clicking a day jumps back to the This Week dashboard anchored on that date.
 */
function MonthPage() {
  const { user } = Route.useRouteContext() as { user: { id: string } };
  const [cursor, setCursor] = useState(() => new Date());
  const year = cursor.getFullYear();
  const month0 = cursor.getMonth();

  const tasksQ = useQuery({ queryKey: ["tasks", user.id], queryFn: () => fetchTasks(user.id) });
  const eventsQ = useQuery({ queryKey: ["events", user.id], queryFn: () => fetchEvents(user.id) });
  const exceptionsQ = useQuery({
    queryKey: ["exceptions", user.id],
    queryFn: () => fetchExceptions(user.id),
  });
  const categoriesQ = useQuery({
    queryKey: ["categories", user.id],
    queryFn: () => fetchCategories(user.id),
  });
  const eventTypesQ = useQuery({ queryKey: ["event_types"], queryFn: () => fetchEventTypes("") });

  const projectsQ = useQuery({
    queryKey: ["multiple_tasks", user.id],
    queryFn: () => fetchMultipleTasks(user.id),
  });
  const care = useChildcareSync();

  const catById = useMemo(() => {
    const m: Record<string, Category> = {};
    for (const c of categoriesQ.data ?? []) m[c.id] = c;
    return m;
  }, [categoriesQ.data]);

  const tasks = tasksQ.data ?? [];
  const events = eventsQ.data ?? [];
  const exceptions = exceptionsQ.data ?? [];
  const eventTypes = eventTypesQ.data ?? [];
  const projects = projectsQ.data ?? [];
  const today = todayLocalStr();

  // Multi-day projects and shopping pickup/delivery ranges, as in the Timeline.
  const spans: SpanItem[] = [
    ...projects.filter(isMultiDayProject).map((m) => ({
      id: m.id,
      label: m.name,
      color: m.category_id ? catById[m.category_id]?.color : undefined,
      ...projectSpan(m)!,
    })),
    ...tasks
      .filter(
        (t) =>
          t.is_shopping &&
          (t.shopping_type === "click_collect" || t.shopping_type === "delivery") &&
          !!t.due_date &&
          !!t.end_date &&
          t.end_date > t.due_date,
      )
      .map((t) => ({
        id: t.id,
        label: t.title,
        color: SHOPPING_TYPES.find((s) => s.id === t.shopping_type)?.color,
        start: t.due_date!,
        end: t.end_date!,
      })),
  ];
  const spanIds = new Set(spans.map((s) => s.id));

  const startDow = new Date(year, month0, 1).getDay();
  const daysInMonth = new Date(year, month0 + 1, 0).getDate();
  const weeks = Array.from({ length: Math.ceil((startDow + daysInMonth) / 7) }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => new Date(year, month0, w * 7 + i - startDow + 1)),
  );

  return (
    <div className="min-h-screen">
      <header className="border-b border-border">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 flex items-center gap-3">
          <Link to="/" className="border border-border p-2 hover:bg-muted" aria-label="Back">
            <ArrowLeft size={14} />
          </Link>
          <div>
            <p className="label-caps text-muted-foreground">WANN</p>
            <h1 className="text-lg font-light tracking-tight">Month</h1>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-6 py-6">
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <button
            onClick={() => setCursor(new Date(year, month0 - 1, 1))}
            className="border border-border p-1 hover:bg-muted"
            aria-label="Previous month"
          >
            <ChevronLeft size={14} />
          </button>
          <p className="text-lg font-light tracking-tight min-w-0 sm:min-w-[10rem]">
            {cursor.toLocaleString(undefined, { month: "long", year: "numeric" })}
          </p>
          <button
            onClick={() => setCursor(new Date(year, month0 + 1, 1))}
            className="border border-border p-1 hover:bg-muted"
            aria-label="Next month"
          >
            <ChevronRight size={14} />
          </button>
          <button
            onClick={() => setCursor(new Date())}
            className="ml-1 border border-border px-2 py-1 text-[10px] label-caps hover:bg-muted"
          >
            Today
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <div key={`h${i}`} className="label-caps text-center text-muted-foreground py-1">
              {d}
            </div>
          ))}
        </div>
        {care.error && (
          <p role="alert" className="text-xs text-red-600 py-1">
            Childcare / Hyatt: {care.error}
          </p>
        )}
        {weeks.map((week) => {
          // Bars only cover this month's days; the padding cells stay empty.
          const inMonth = week.filter((d) => d.getMonth() === month0).map(formatLocalDate);
          const offset = week.findIndex((d) => d.getMonth() === month0);
          const bars = layoutWeekBars(spans, inMonth);
          const lanes = bars.reduce((n, b) => Math.max(n, b.lane + 1), 0);
          return (
            <div key={formatLocalDate(week[0])} className="relative grid grid-cols-7 gap-1 mb-1">
              {week.map((d) => {
                const date = formatLocalDate(d);
                if (d.getMonth() !== month0) return <div key={date} />;
                const isToday = date === today;
                const shifts = care.ready
                  ? shiftsOnDate(date, care.workWeeklyOn(date), care.workOverrides)
                  : [];
                const careSlots = care.ready
                  ? careOnDate(date, care.weeklyOn(date), care.overrides, shifts)
                  : [];
                const schedule = [
                  ...careSlots.map((c) => ({
                    key: `care-${c.start}`,
                    label: `${carerName(c.carer, care.carerNames)} ${shortHourRange(c.start, c.end)}`,
                    background: CARE_COLORS[c.carer as Exclude<CareCarer, "Unassigned">],
                    className: "text-slate-800",
                  })),
                  ...shifts.map((s) => ({
                    key: `hyatt-${s.start}`,
                    label: `Hyatt ${shortHourRange(s.start, s.end)}`,
                    background: HYATT_COLOR,
                    className: "text-white",
                  })),
                ];
                const items: Array<{
                  key: string;
                  label: string;
                  color?: string;
                  critical?: boolean;
                }> = [
                  ...eventsOnDate(events, date).map((e) => ({
                    key: `ev-${e.id}`,
                    label: e.name,
                    color: resolveEventColor(e, eventTypes),
                  })),
                  ...projects
                    .filter((m) => !isMultiDayProject(m) && projectSpan(m)?.start === date)
                    .map((m) => ({
                      key: `p-${m.id}`,
                      label: m.name,
                      color: m.category_id ? catById[m.category_id]?.color : undefined,
                    })),
                  ...effectiveOccurrencesOnDate(tasks, exceptions, date)
                    .filter((o) => !spanIds.has(o.task.id))
                    .sort((a, b) =>
                      (a.effectiveTime ?? "99").localeCompare(b.effectiveTime ?? "99"),
                    )
                    .map((o) => ({
                      key: `t-${o.task.id}-${o.originalDate}`,
                      label: `${o.effectiveTime ? `${shortTime(o.effectiveTime)} ` : ""}${o.task.title || "(제목 없음)"}`,
                      color: o.task.category_id ? catById[o.task.category_id]?.color : undefined,
                      critical: !!o.task.is_critical,
                    })),
                ];
                return (
                  <Link
                    key={date}
                    to="/"
                    search={{ date }}
                    className={`min-w-0 min-h-[6rem] border p-1 text-left hover:bg-muted flex flex-col ${
                      isToday ? "border-foreground border-2" : "border-border"
                    }`}
                  >
                    <span
                      className={`text-xs leading-4 flex-shrink-0 ${isToday ? "font-medium" : ""}`}
                    >
                      {d.getDate()}
                    </span>
                    {/* room for the bars drawn over this week row */}
                    <div className="flex-shrink-0" style={{ height: lanes * BAR_H }} />
                    <div className="mt-1 flex flex-col gap-0.5">
                      {schedule.map((it) => (
                        <span
                          key={it.key}
                          title={it.label}
                          className={`text-[9px] px-1 leading-tight break-words sm:truncate ${it.className}`}
                          style={{ background: it.background }}
                        >
                          {it.label}
                        </span>
                      ))}
                      {items.map((it) => (
                        <span
                          key={it.key}
                          title={it.label}
                          className={`text-[9px] truncate flex-shrink-0 px-1 leading-tight ${it.critical ? "border-2 border-destructive" : ""}`}
                          style={{ background: it.color ? `${it.color}80` : "var(--muted)" }}
                        >
                          {it.label}
                        </span>
                      ))}
                    </div>
                  </Link>
                );
              })}
              {bars.map((b) => (
                <span
                  key={b.id}
                  title={`${b.label} · ${b.start} – ${b.end}`}
                  className="absolute pointer-events-none text-[9px] leading-[14px] px-1 truncate border border-foreground/20"
                  style={{
                    height: BAR_H - 2,
                    top: 22 + b.lane * BAR_H,
                    left: `calc((100% + 4px) / 7 * ${offset + b.from} + 3px)`,
                    width: `calc((100% + 4px) / 7 * ${b.to - b.from + 1} - 10px)`,
                    background: b.color
                      ? `color-mix(in srgb, ${b.color} 50%, var(--background))`
                      : "var(--muted)",
                  }}
                >
                  {b.continuesLeft ? "‹ " : ""}
                  {b.label}
                  {b.continuesRight ? " ›" : ""}
                </span>
              ))}
            </div>
          );
        })}
      </main>
    </div>
  );
}
