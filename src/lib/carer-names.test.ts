import { strict as assert } from "node:assert";
import { test } from "node:test";
import { carerLabel, carerName, normalizeCarerNames } from "./carer-names.ts";

test("defaults match the previous hard-coded labels", () => {
  assert.equal(carerLabel("Youn"), "Tanji with Yeon");
  assert.equal(carerLabel("Lach"), "Tanji with Lach");
  assert.equal(carerLabel("Childcare"), "Tanji at Sage");
  assert.equal(carerLabel("Shared"), "Tanji with Yeon & Lach");
  assert.equal(carerLabel("Unassigned"), "Tanji · Unassigned");
});

test("custom names are used, Shared follows renamed carers unless set", () => {
  const names = { Lach: "Dad", Childcare: "Little Sprouts" };
  assert.equal(carerName("Lach", names), "Dad");
  assert.equal(carerLabel("Childcare", names), "Tanji at Little Sprouts");
  assert.equal(carerName("Shared", names), "Yeon & Dad");
  assert.equal(carerName("Shared", { ...names, Shared: "Both" }), "Both");
});

test("normalize drops unknown keys, blanks and non-strings, trims and caps length", () => {
  assert.deepEqual(normalizeCarerNames(null), {});
  assert.deepEqual(normalizeCarerNames([]), {});
  assert.deepEqual(
    normalizeCarerNames({ Youn: "  연 ", Lach: "", Childcare: 3, Unassigned: "x", Foo: "y", Shared: "a".repeat(40) }),
    { Youn: "연", Shared: "a".repeat(30) },
  );
});
