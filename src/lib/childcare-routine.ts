/**
 * Effective-dated weekly childcare routines (Issue #23).
 * `weekly` on childcare_schedules is the base routine; each version in
 * `weekly_versions` replaces it from its `from` date (inclusive) onward,
 * until a later version starts. Dates are local YYYY-MM-DD strings.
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

/** Valid versions, sorted by start date, one per date (last one wins). */
export function normalizeVersions(versions: unknown): WeeklyVersion[] {
  if (!Array.isArray(versions)) return [];
  const byDate = new Map<string, WeeklyVersion>();
  for (const v of versions) {
    if (v && isIsoDate((v as WeeklyVersion).from) && Array.isArray((v as WeeklyVersion).weekly)) {
      byDate.set((v as WeeklyVersion).from, {
        from: (v as WeeklyVersion).from,
        weekly: (v as WeeklyVersion).weekly,
      });
    }
  }
  return [...byDate.values()].sort((a, b) => a.from.localeCompare(b.from));
}

/** Index of the version effective on `date`, or -1 for the base routine. */
export function versionIndexForDate(date: string, versions: WeeklyVersion[]): number {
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
export function upsertVersion(
  versions: WeeklyVersion[],
  from: string,
  weekly: RoutineBlock[],
): WeeklyVersion[] {
  return normalizeVersions([...versions.filter((v) => v.from !== from), { from, weekly }]);
}

export function removeVersion(versions: WeeklyVersion[], from: string): WeeklyVersion[] {
  return versions.filter((v) => v.from !== from);
}

/** Last date the routine at `index` (-1 = base) applies, or null if open-ended. */
export function versionEndDate(index: number, versions: WeeklyVersion[]): string | null {
  const next = versions[index + 1];
  if (!next) return null;
  const d = new Date(next.from + "T12:00:00");
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
