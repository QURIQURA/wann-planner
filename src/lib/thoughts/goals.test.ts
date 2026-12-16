import { strict as assert } from "node:assert";
import { test } from "node:test";
import { summarizeGoalNote } from "./goals.ts";

test("counts tasks, finds next open item and summary line", () => {
  const s = summarizeGoalNote(
    [
      "# 2027 목표",
      "",
      "> 올해는 **몸**을 먼저 챙기기",
      "",
      "- [x] 운동 등록",
      "- [ ] 주 3회 수영 [[11111111-1111-4111-8111-111111111111|수영장]]",
      "  - [X] 수영복 사기",
      "1. [ ] 책 12권",
    ].join("\n"),
  );
  assert.equal(s.total, 4);
  assert.equal(s.done, 2);
  assert.equal(s.percent, 50);
  assert.equal(s.next, "주 3회 수영 수영장");
  assert.equal(s.summary, "올해는 몸을 먼저 챙기기");
});

test("no tasks and no text", () => {
  assert.deepEqual(summarizeGoalNote(""), {
    total: 0,
    done: 0,
    percent: 0,
    next: null,
    summary: null,
  });
});

test("all done has no next item; plain list items are not the summary", () => {
  const s = summarizeGoalNote("- note\n- [x] a\n- [x] b\nreal line");
  assert.equal(s.next, null);
  assert.equal(s.percent, 100);
  assert.equal(s.summary, "real line");
});

test("ignores checkboxes inside code fences", () => {
  const s = summarizeGoalNote("```\n- [ ] not a task\n```\n- [ ] task");
  assert.equal(s.total, 1);
  assert.equal(s.next, "task");
});
