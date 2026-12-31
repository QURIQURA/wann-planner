import { strict as assert } from "node:assert";
import { test } from "node:test";
import { careOnDate, layoutWeekBars, shortHourRange } from "./month-schedule.ts";

// 2030-01-07 is a Monday, 2030-01-06 a Sunday.
const routine = [{ day: 1, start: 7.5, end: 18, carer: "Childcare" as const }];

test("routine keeps half-hour starts and leaves unassigned time out", () => {
  assert.deepEqual(careOnDate("2030-01-07", routine, [], []), [
    { start: 7.5, end: 18, carer: "Childcare" },
  ]);
  assert.deepEqual(careOnDate("2030-01-06", routine, [], []), []);
});

test("date override beats the routine, on that date only", () => {
  const o = [{ date: "2030-01-07", start: 12, end: 20, carer: "Youn" as const }];
  assert.deepEqual(careOnDate("2030-01-07", routine, o, []), [
    { start: 7.5, end: 12, carer: "Childcare" },
    { start: 12, end: 20, carer: "Youn" },
  ]);
  assert.deepEqual(careOnDate("2030-01-14", routine, o, []), [
    { start: 7.5, end: 18, carer: "Childcare" },
  ]);
});

test("override to Unassigned clears the routine", () => {
  const o = [{ date: "2030-01-07", start: 0, end: 24, carer: "Unassigned" as const }];
  assert.deepEqual(careOnDate("2030-01-07", routine, o, []), []);
});

test("unassigned time during a Hyatt shift is Lach; assigned care is kept", () => {
  const shift = [{ start: 7.5, end: 15.5 }];
  assert.deepEqual(careOnDate("2030-01-06", routine, [], shift), [
    { start: 7.5, end: 15.5, carer: "Lach" },
  ]);
  assert.deepEqual(careOnDate("2030-01-07", routine, [], [{ start: 10, end: 19 }]), [
    { start: 7.5, end: 18, carer: "Childcare" },
    { start: 18, end: 19, carer: "Lach" },
  ]);
});

test("short hour range", () => {
  assert.equal(shortHourRange(7.5, 18), "7:30–18");
});

test("bars clip to the week and use separate lanes only when overlapping", () => {
  const days = [
    "2030-01-06",
    "2030-01-07",
    "2030-01-08",
    "2030-01-09",
    "2030-01-10",
    "2030-01-11",
    "2030-01-12",
  ];
  const bars = layoutWeekBars(
    [
      { id: "a", label: "a", start: "2029-12-01", end: "2030-01-07" },
      { id: "b", label: "b", start: "2030-01-07", end: "2030-02-01" },
      { id: "c", label: "c", start: "2030-01-08", end: "2030-01-09" },
      { id: "d", label: "d", start: "2030-01-13", end: "2030-01-14" },
    ],
    days,
  );
  assert.deepEqual(
    bars.map((b) => [b.id, b.from, b.to, b.lane, b.continuesLeft, b.continuesRight]),
    [
      ["a", 0, 1, 0, true, false],
      ["b", 1, 6, 1, false, true],
      ["c", 2, 3, 0, false, false],
    ],
  );
});
