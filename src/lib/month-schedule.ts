/**
 * Per-date care blocks and multi-day bars for the Month grid (Issue #58).
 * Pure functions; the caller resolves which weekly routine is in effect.
 */
import type { CareCarer, CareSlot, WorkBlock } from "./hyatt-shifts";

type CareRoutineBlock = { day: number; start: number; end: number; carer: CareCarer };
type CareDateOverride = { date: string; start: number; end: number; carer: CareCarer };

/**
 * Who cares on `date`, as merged blocks with unassigned time left out.
 * Same rules as the Daily view: a date override beats the routine, and
 * unassigned time during a Hyatt shift is Lach. Resolved per half hour so
 * 07:30 starts are exact.
 */
export function careOnDate(
  date: string,
  routine: CareRoutineBlock[],
  overrides: CareDateOverride[],
  shifts: Pick<WorkBlock, "start" | "end">[],
): CareSlot[] {
  const day = new Date(date + "T12:00:00").getDay();
  const dayRoutine = routine.filter((b) => b.day === day);
  const dayOverrides = overrides.filter((o) => o.date === date);
  const out: CareSlot[] = [];
  for (let start = 0; start < 24; start += 0.5) {
    const end = start + 0.5;
    const covers = (b: { start: number; end: number }) => b.start <= start && b.end >= end;
    let carer = (dayOverrides.find(covers) ?? dayRoutine.find(covers))?.carer ?? "Unassigned";
    if (carer === "Unassigned" && shifts.some(covers)) carer = "Lach";
    if (carer === "Unassigned") continue;
    const prev = out[out.length - 1];
    if (prev && prev.end === start && prev.carer === carer) prev.end = end;
    else out.push({ start, end, carer });
  }
  return out;
}

/** Compact range for a small cell: 8–18, 7:30–15:30. */
export function shortHourRange(start: number, end: number): string {
  const h = (n: number) => `${Math.floor(n)}${n % 1 ? ":30" : ""}`;
  return `${h(start)}–${h(end)}`;
}

export type SpanItem = { id: string; label: string; color?: string; start: string; end: string };
export type WeekBar = SpanItem & {
  /** Index of the first / last covered day within the week. */
  from: number;
  to: number;
  lane: number;
  continuesLeft: boolean;
  continuesRight: boolean;
};

/** Place multi-day items on one week row; overlapping items get separate lanes. */
export function layoutWeekBars(items: SpanItem[], days: string[]): WeekBar[] {
  const first = days[0];
  const last = days[days.length - 1];
  const laneEnds: string[] = [];
  return items
    .filter((i) => i.start <= last && i.end >= first)
    .sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label))
    .map((i) => {
      let lane = laneEnds.findIndex((e) => e < i.start);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = i.end;
      const continuesLeft = i.start < first;
      const continuesRight = i.end > last;
      return {
        ...i,
        lane,
        continuesLeft,
        continuesRight,
        from: continuesLeft ? 0 : days.indexOf(i.start),
        to: continuesRight ? days.length - 1 : days.indexOf(i.end),
      };
    });
}
