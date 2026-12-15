import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  normalizeVersions,
  normalizeDatedVersions,
  removeVersion,
  upsertVersion,
  versionEndDate,
  versionIndexForDate,
  weeklyForDate,
  type RoutineBlock,
} from "./childcare-routine.ts";

const base: RoutineBlock[] = [{ day: 1, start: 8, end: 20, carer: "Youn" }];
const fullTime: RoutineBlock[] = [{ day: 1, start: 8, end: 18, carer: "Childcare" }];
const later: RoutineBlock[] = [{ day: 1, start: 8, end: 20, carer: "Lach" }];

test("no versions: base routine everywhere (backward compatible)", () => {
  assert.equal(weeklyForDate("2030-01-01", base, []), base);
  assert.equal(versionIndexForDate("2030-01-01", []), -1);
});
test("version applies from its start date inclusive, base before", () => {
  const v = [{ from: "2027-01-18", weekly: fullTime }];
  assert.equal(weeklyForDate("2027-01-17", base, v), base);
  assert.equal(weeklyForDate("2027-01-18", base, v), fullTime);
  assert.equal(weeklyForDate("2027-06-01", base, v), fullTime);
});
test("latest started version wins, regardless of array order", () => {
  const v = [
    { from: "2027-07-01", weekly: later },
    { from: "2027-01-18", weekly: fullTime },
  ];
  assert.equal(weeklyForDate("2027-03-01", base, v), fullTime);
  assert.equal(weeklyForDate("2027-07-01", base, v), later);
  const sorted = normalizeVersions(v);
  assert.deepEqual(
    sorted.map((x) => x.from),
    ["2027-01-18", "2027-07-01"],
  );
  assert.equal(versionIndexForDate("2027-03-01", sorted), 0);
  assert.equal(versionEndDate(-1, sorted), "2027-01-17");
  assert.equal(versionEndDate(0, sorted), "2027-06-30");
  assert.equal(versionEndDate(1, sorted), null);
});
test("upsert replaces same date, remove drops it, invalid entries ignored", () => {
  let v = upsertVersion([], "2027-01-18", fullTime);
  v = upsertVersion(v, "2027-01-18", later);
  assert.equal(v.length, 1);
  assert.equal(v[0].weekly, later);
  assert.deepEqual(removeVersion(v, "2027-01-18"), []);
  assert.deepEqual(
    normalizeVersions([
      { from: "bad", weekly: [] },
      null,
      { from: "2027-02-30x", weekly: [] },
      { from: "2027-02-30", weekly: [] },
    ]),
    [],
  );
  assert.deepEqual(normalizeVersions("nope"), []);
});

test("Hyatt shift routines use the same dated rules (Issue #25)", () => {
  type Shift = { day: number; start: number; end: number };
  const base: Shift[] = [{ day: 4, start: 10, end: 18 }];
  const versions = normalizeDatedVersions<Shift>([
    { from: "2027-01-18", weekly: [{ day: 5, start: 7.5, end: 15.5 }] },
    { from: "nope", weekly: [] },
  ]);
  assert.equal(versions.length, 1);
  assert.deepEqual(weeklyForDate("2027-01-14", base, versions), base);
  assert.deepEqual(weeklyForDate("2027-01-18", base, versions), [{ day: 5, start: 7.5, end: 15.5 }]);
  const added = upsertVersion(versions, "2027-03-01", [] as Shift[]);
  assert.deepEqual(added.map((v) => v.from), ["2027-01-18", "2027-03-01"]);
  assert.deepEqual(weeklyForDate("2027-03-05", base, added), []);
  assert.deepEqual(removeVersion(added, "2027-01-18").map((v) => v.from), ["2027-03-01"]);
});

test("splitPastPeriods hides periods that ended before today (Issue #34)", async () => {
  const { splitPastPeriods } = await import("./childcare-routine.ts");
  const versions = [{ from: "2026-12-14" }, { from: "2026-12-27" }, { from: "2027-01-18" }];
  // base ends 12-13 (past), 12-14 version ends 12-26 (current), others future
  assert.deepEqual(splitPastPeriods("2026-12-15", versions, 0), { visible: [0, 1, 2], past: [-1] });
  // selected past period stays visible
  assert.deepEqual(splitPastPeriods("2026-12-15", versions, -1), { visible: [-1, 0, 1, 2], past: [-1] });
  // a period ending today is not past
  assert.deepEqual(splitPastPeriods("2026-12-26", versions, 0).past, [-1]);
  assert.deepEqual(splitPastPeriods("2026-12-27", versions, 1).past, [-1, 0]);
  // no versions: base never ends
  assert.deepEqual(splitPastPeriods("2026-12-15", [], -1), { visible: [-1], past: [] });
});

test("periodAnchorDate picks a date inside the period (Issue #36)", async () => {
  const { periodAnchorDate } = await import("./childcare-routine.ts");
  const versions = [{ from: "2026-12-14" }, { from: "2026-12-27" }, { from: "2027-01-18" }];
  assert.equal(periodAnchorDate(0, versions, "2026-12-15"), "2026-12-15"); // current
  assert.equal(periodAnchorDate(1, versions, "2026-12-15"), "2026-12-27"); // future -> start
  assert.equal(periodAnchorDate(2, versions, "2026-12-15"), "2027-01-18");
  assert.equal(periodAnchorDate(-1, versions, "2026-12-15"), "2026-12-13"); // past base -> end
  assert.equal(periodAnchorDate(-1, [], "2026-12-15"), "2026-12-15");
  // the anchor maps back to the same period
  for (const i of [-1, 0, 1, 2]) assert.equal(versionIndexForDate(periodAnchorDate(i, versions, "2026-12-15"), versions), i);
});
