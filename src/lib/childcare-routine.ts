/**
 * Effective-dated weekly childcare routines (Issue #23).
 * `weekly` on childcare_schedules is the base routine; each version in
 * `weekly_versions` replaces it from its `from` date (inclusive) onward,
 * until a later version starts. Dates are local YYYY-MM-DD strings.
 * Hyatt shifts (`work_weekly` / `work_weekly_versions`, Issue #25) use the same rules.
 */
export type RoutineCarer = "Youn" | "Lach" | "Childcare" | "Shared" | "Unassigned";
export type RoutineBlock = { day: number; start: number; end: number; carer: RoutineCarer };

export type WeeklyVersion = { from: string; weekly: RoutineBlock[] };

export const isIsoDate = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T12:00:00");
  return (
    !Number.isNaN(d.getTime()) &&
    d.getFullYear() === +s.slice(0, 4) &&
    d.getMonth() + 1 === +s.slice(5, 7) &&
    d.getDate() === +s.slice(8, 10)
  );
};

/** A weekly routine of any block type that applies from `from` (inclusive). */
export type DatedVersion<T> = { from: string; weekly: T[] };

/** Valid versions, sorted by start date, one per date (last one wins). */
export function normalizeDatedVersions<T>(versions: unknown): DatedVersion<T>[] {
  if (!Array.isArray(versions)) return [];
  const byDate = new Map<string, DatedVersion<T>>();
  for (const v of versions) {
    const dv = v as DatedVersion<T>;
    if (v && isIsoDate(dv.from) && Array.isArray(dv.weekly)) {
      byDate.set(dv.from, { from: dv.from, weekly: dv.weekly });
    }
  }
  return [...byDate.values()].sort((a, b) => a.from.localeCompare(b.from));
}

export function normalizeVersions(versions: unknown): WeeklyVersion[] {
  return normalizeDatedVersions<RoutineBlock>(versions);
}

/** Index of the version effective on `date`, or -1 for the base routine. */
export function versionIndexForDate(date: string, versions: { from: string }[]): number {
  let idx = -1;
  versions.forEach((v, i) => {
    if (v.from <= date) idx = i;
  });
  return idx;
}

export function weeklyForDate<T>(
  date: string,
  base: T[],
  versions: { from: string; weekly: T[] }[],
): T[] {
  const sorted = versions.slice().sort((a, b) => a.from.localeCompare(b.from));
  let weekly = base;
  for (const v of sorted) if (v.from <= date) weekly = v.weekly;
  return weekly;
}

/** Add (or replace) the version starting on `from`. */
export function upsertVersion<T>(
  versions: DatedVersion<T>[],
  from: string,
  weekly: T[],
): DatedVersion<T>[] {
  return normalizeDatedVersions<T>([...versions.filter((v) => v.from !== from), { from, weekly }]);
}

export function removeVersion<T>(versions: DatedVersion<T>[], from: string): DatedVersion<T>[] {
  return versions.filter((v) => v.from !== from);
}

/** Last date the routine at `index` (-1 = base) applies, or null if open-ended. */
export function versionEndDate(index: number, versions: { from: string }[]): string | null {
  const next = versions[index + 1];
  if (!next) return null;
  const d = new Date(next.from + "T12:00:00");
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Issue #34: split period indices (-1 = base routine, then each version) into those shown as chips and
 * those that ended before `today` (shown in a "Past" dropdown). The selected period always stays visible.
 */
export function splitPastPeriods(
  today: string,
  versions: { from: string }[],
  selectedIdx: number,
): { visible: number[]; past: number[] } {
  const visible: number[] = [];
  const past: number[] = [];
  for (let idx = -1; idx < versions.length; idx++) {
    const end = versionEndDate(idx, versions);
    const ended = end !== null && end < today;
    if (ended) past.push(idx);
    if (!ended || idx === selectedIdx) visible.push(idx);
  }
  return { visible, past };
}

/**
 * Issue #36: one real date inside a period (-1 = base routine), used to keep the care and Hyatt views on the
 * same date. Today if the period includes today, else its start (future period) or end (past period).
 */
export function periodAnchorDate(index: number, versions: { from: string }[], today: string): string {
  const start = index < 0 ? null : versions[index].from;
  const end = versionEndDate(index, versions);
  if (start && today < start) return start;
  if (end && today > end) return end;
  return today;
}
