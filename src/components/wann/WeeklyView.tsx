import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  effectiveOccurrencesOnDate,
  eventsOnDate,
  shiftDate,
  startOfWeek,
  todayLocalStr,
  type Category,
  type EventEntry,
  type EventType,
  type RecurringException,
  type Task,
} from "@/lib/wann-data";
import { resolveEventColor } from "@/lib/wann-events";
import { useChildcareSync } from "@/lib/use-childcare-sync";
import { CareShiftChips } from "./CareShiftChips";
import { useMeals } from "@/lib/meals/use-meals";
import { MealChips } from "@/components/meals/MealChips";

const DOW = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * A single Sun–Sat row lifted straight out of the Month view's grid-cell
 * style (same item list / critical-border / today-highlight logic as
 * month.tsx) — a compact "this week at a glance" that sits above the
 * Timeline on the Dashboard. It is controlled by the Dashboard's shared anchor
 * date (the same one the Shopping List and Timeline follow), so its
 * prev/Today/next buttons move every anchored widget together. Each day's cell
 * leads with childcare, Hyatt shifts and family menus, then lists every item (no truncation) and grows taller as a day fills up —
 * since all 7 cells share one CSS grid row, the whole row grows together to
 * match the busiest day.
 */
export function WeeklyView({
  tasks,
  exceptions,
  events,
  eventTypes,
  categories,
  anchorKey,
  onAnchorChange,
}: {
  tasks: Task[];
  exceptions: RecurringException[];
  events: EventEntry[];
  eventTypes: EventType[];
  categories: Category[];
  /** formatLocalDate(anchor) — the Dashboard's shared anchor date. */
  anchorKey: string;
  /** Set the shared anchor (day click, prev/next week, Today). */
  onAnchorChange: (date: string) => void;
}) {
  const today = todayLocalStr();
  const care = useChildcareSync();
  const weekStart = startOfWeek(anchorKey);
  const meals = useMeals(weekStart, shiftDate(weekStart, 6));

  const catById: Record<string, Category> = {};
  for (const c of categories) catById[c.id] = c;

  const days = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart, i));
  const monthLabel = (() => {
    const [y, m] = weekStart.split("-");
    return `${y}.${m}`;
  })();

  return (
    <section className="card-flat p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="label-caps">Weekly View</p>
          <p className="text-xs text-muted-foreground">{monthLabel}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onAnchorChange(shiftDate(anchorKey, -7))}
            className="border border-border p-1.5 hover:bg-muted"
            aria-label="Previous week"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            onClick={() => onAnchorChange(today)}
            className="border border-border px-3 py-1 label-caps hover:bg-muted"
          >
            Today
          </button>
          <button
            onClick={() => onAnchorChange(shiftDate(anchorKey, 7))}
            className="border border-border p-1.5 hover:bg-muted"
            aria-label="Next week"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {meals.error && (
        <p role="alert" className="text-xs text-red-600 mb-2">
          Meals: {meals.error.message}
        </p>
      )}
      {care.error && (
        <p role="alert" className="text-xs text-red-600 mb-2">
          Childcare / Hyatt: {care.error}
        </p>
      )}

      <div className="grid grid-cols-7 gap-1">
        {DOW.map((d, i) => (
          <div key={`h${i}`} className="label-caps text-center text-muted-foreground py-1">
            {d}
          </div>
        ))}
        {days.map((dateStr) => {
          const occs = effectiveOccurrencesOnDate(tasks, exceptions, dateStr);
          const dayEvents = eventsOnDate(events, dateStr);
          const isToday = dateStr === today;

          const items: Array<{ key: string; label: string; color?: string; critical?: boolean }> = [
            ...dayEvents.map((e) => ({
              key: `ev-${e.id}`,
              label: e.name,
              color: resolveEventColor(e, eventTypes),
            })),
            ...occs.map((o) => ({
              key: `t-${o.task.id}-${o.originalDate}`,
              label: o.task.title || "(제목 없음)",
              color: o.task.category_id ? catById[o.task.category_id]?.color : undefined,
              critical: !!o.task.is_critical,
            })),
          ];

          return (
            <button
              key={dateStr}
              onClick={() => onAnchorChange(dateStr)}
              className={`relative min-w-0 min-h-[6rem] border p-1 text-left hover:bg-muted flex flex-col ${
                isToday ? "border-foreground border-2" : "border-border"
              }`}
            >
              <span className={`text-xs flex-shrink-0 ${isToday ? "font-medium" : ""}`}>
                {Number(dateStr.slice(-2))}
              </span>
              <div className="mt-1 flex flex-col gap-0.5">
                <CareShiftChips date={dateStr} care={care} />
                <MealChips date={dateStr} meals={meals.data ?? []} />
                {items.map((it) => (
                  <span
                    key={it.key}
                    className={`text-[9px] truncate px-1 leading-tight ${it.critical ? "border-2 border-destructive" : ""}`}
                    style={{ background: it.color ? `${it.color}80` : "var(--muted)" }}
                  >
                    {it.label}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
