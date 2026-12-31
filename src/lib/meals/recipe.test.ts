import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  addDays,
  amountLabel,
  findHelloFreshUrl,
  isHelloFreshUrl,
  matchSteps,
  mondayOf,
  parseIngredientLine,
  parseRecipeHtml,
  parseRecipeText,
  prepGroupFor,
  prepItemsFor,
  slotsFor,
  stepFromDb,
  stepToDb,
} from "./recipe.ts";

// Same structure as a HelloFresh AU recipe page (checked 2026-12-31); the wording is made up.
const ing = (id: string, name: string, shipped = true) => ({ id, name, shipped });
const recipe = {
  name: "Soy Chicken Bowl",
  prepTime: "PT30M",
  ingredients: [
    ing("a", "Chicken breast"),
    ing("b", "Jasmine rice"),
    ing("c", "Sweet soy seasoning"),
    ing("d", "Green beans"),
    ing("e", "Potato"),
    ing("f", "Olive oil", false),
  ],
  yields: [
    {
      yields: 2,
      ingredients: [
        ["a", 330, "g"],
        ["b", 1, "packet"],
        ["c", 1, "sachet"],
        ["d", 1, "packet"],
        ["e", 2, "unit"],
        ["f", null, ""],
      ].map(([id, amount, unit]) => ({ id, amount, unit })),
    },
    { yields: 4, ingredients: [{ id: "a", amount: 660, unit: "g" }] },
  ],
  steps: [
    {
      index: 2,
      instructions:
        "<p>• Coat the chicken in the sweet soy seasoning.</p><p>• Trim the green beans &amp; chop the potato.</p>",
      images: [{ caption: "Get prepped" }],
    },
    {
      index: 1,
      instructions: "<p>• Boil the jasmine rice.</p>",
      images: [{ caption: "Cook the rice" }],
    },
    { index: 3, instructions: "<p>• Fry the chicken in olive oil.</p>", images: [] },
  ],
};
const ld = {
  "@type": "Recipe",
  name: "Soy Chicken Bowl",
  totalTime: "PT30M",
  recipeYield: 2,
  recipeIngredient: ["330 g Chicken breast", "1 packet Jasmine rice"],
  recipeInstructions: [
    { "@type": "HowToStep", text: "<p>• Boil the rice.</p>" },
    { "@type": "HowToStep", text: "<p>• Fry the chicken.</p>" },
  ],
};
const page = (next: unknown, l: unknown) =>
  `<html><script type="application/ld+json">{"@type":"BreadcrumbList"}</script><script type="application/ld+json">${JSON.stringify(l)}</script>` +
  (next
    ? `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { ssrPayload: { recipe: next } } } })}</script>`
    : "") +
  "</html>";

test("reads a HelloFresh page: order, titles, amounts for 2, pantry", () => {
  const r = parseRecipeHtml(page(recipe, ld))!;
  assert.equal(r.name, "Soy Chicken Bowl");
  assert.equal(r.minutes, 30);
  assert.deepEqual(
    r.steps.map((s) => s.title),
    ["Cook the rice", "Get prepped", ""],
  );
  assert.equal(
    r.steps[1].text,
    "Coat the chicken in the sweet soy seasoning.\nTrim the green beans & chop the potato.",
  );
  const by = Object.fromEntries(r.ingredients.map((i) => [i.name, i]));
  assert.deepEqual(
    [
      by["Chicken breast"].quantity,
      by["Chicken breast"].unit,
      by["Chicken breast"].steps,
      by["Chicken breast"].prep,
    ],
    [330, "g", [1, 2], "meat"],
  );
  assert.deepEqual([by["Jasmine rice"].steps, by["Jasmine rice"].prep], [[0], "rice"]);
  assert.equal(by["Potato"].prep, "starch");
  assert.equal(by["Olive oil"].pantry, true);
});

test("keeps amounts written as text", () => {
  const amounts = ["1¼", "½", null, 0].map((amount) => {
    const y = [{ yields: 2, ingredients: [{ id: "b", amount, unit: "cup" }] }];
    return amountLabel(parseRecipeHtml(page({ ...recipe, yields: y }, ld))!.ingredients[0]);
  });
  assert.deepEqual(amounts, ["1¼ cup", "0.5 cup", "", ""]);
});

test("falls back to the public recipe data when the page data changes", () => {
  const r = parseRecipeHtml(page(null, ld))!;
  assert.deepEqual(
    r.ingredients.map((i) => [i.name, i.quantity, i.steps]),
    [
      ["Chicken breast", 330, [1]],
      ["Jasmine rice", 1, [0]],
    ],
  );
});

test("a page without a recipe gives null", () => {
  assert.equal(parseRecipeHtml("<html>menu</html>"), null);
  assert.equal(parseRecipeHtml(page(null, { "@type": "WebPage", name: "x" })), null);
  assert.equal(parseRecipeHtml('<script type="application/ld+json">{broken</script>'), null);
});

test("only real HelloFresh links are accepted", () => {
  assert.equal(
    findHelloFreshUrl("Try this! https://www.hellofresh.com.au/recipes/abc-123?utm=1 yum"),
    "https://www.hellofresh.com.au/recipes/abc-123",
  );
  assert.equal(
    findHelloFreshUrl("hellofresh.com.au/recipes/abc"),
    "https://hellofresh.com.au/recipes/abc",
  );
  assert.equal(findHelloFreshUrl("김치볶음밥"), null);
  for (const bad of [
    "https://hellofresh.com.au.evil.com/x",
    "http://www.hellofresh.com.au/x",
    "https://evil.com/hellofresh.com.au",
    "https://a@www.hellofresh.com.au/x",
    "https://www.hellofresh.com.au:8080/x",
  ])
    assert.equal(isHelloFreshUrl(bad), false, bad);
});

test("ingredient lines", () => {
  assert.deepEqual(parseIngredientLine("330 g Chicken breast"), {
    name: "Chicken breast",
    quantity: 330,
    unit: "g",
  });
  assert.deepEqual(parseIngredientLine("2 garlic"), { name: "garlic", quantity: 2, unit: "" });
  assert.deepEqual(parseIngredientLine("1/2 cup water"), {
    name: "water",
    quantity: 0.5,
    unit: "cup",
  });
  assert.deepEqual(parseIngredientLine("김치 1컵"), { name: "김치 1컵", quantity: null, unit: "" });
});

test("prep groups leave look-alikes out", () => {
  const cases: [string, string | null][] = [
    ["Jasmine rice", "rice"],
    ["Rice vinegar", null],
    ["Rice noodles", null],
    ["Beef mince", "meat"],
    ["Chicken stock powder", null],
    ["Chat potatoes", "starch"],
    ["Potato starch", null],
    ["감자", "starch"],
    ["닭다리살", "meat"],
    ["애호박", null],
    ["Cornflour", null],
  ];
  for (const [n, g] of cases) assert.equal(prepGroupFor(n), g, n);
});

test("step matching", () => {
  const s = (text: string) => ({ title: "", text });
  assert.deepEqual(matchSteps("Asian greens", [s("Chop the Asian greens."), s("Rest.")]), [0]);
  assert.deepEqual(matchSteps("Chat potatoes", [s("Preheat."), s("Halve the potatoes.")]), [1]);
  assert.deepEqual(matchSteps("감자", [s("물을 끓인다"), s("감자를 넣는다")]), [1]);
  assert.deepEqual(matchSteps("Saffron", [s("Boil water.")]), []);
});

test("Monday list: seasoning goes with the meat, late-week meat starts as Freeze", () => {
  const r = parseRecipeHtml(page(recipe, ld))!;
  const tue = prepItemsFor(r.ingredients, 1);
  assert.deepEqual(
    tue.map((i) => [i.grp, i.content, i.freeze]),
    [
      ["meat", "Chicken breast, 330 g + Sweet soy seasoning", false],
      ["rice", "Jasmine rice, 1 packet", false],
      ["starch", "Potato, 2", false],
    ],
  );
  assert.equal(prepItemsFor(r.ingredients, 2)[0].freeze, false);
  assert.deepEqual(
    prepItemsFor(r.ingredients, 3).map((i) => i.freeze),
    [true, false, false],
  );
});

test("pasted text, Korean and English", () => {
  const r = parseRecipeText(
    "김치볶음밥\n재료\n- 밥 2공기\n1 cup 김치\n만드는 법\n1. 김치를 볶는다\n2. 밥을 넣는다",
  )!;
  assert.equal(r.name, "김치볶음밥");
  assert.deepEqual(
    r.steps.map((s) => s.text),
    ["김치를 볶는다", "밥을 넣는다"],
  );
  assert.equal(r.ingredients.length, 2);
  assert.equal(parseRecipeText("just a note"), null);
  assert.equal(
    parseRecipeText("Stew\nIngredients\n500 g beef\nMethod\nStep 1: Brown the beef")!.steps[0].text,
    "Brown the beef",
  );
});

test("weeks run Monday to Sunday; weekends have three meals", () => {
  assert.equal(mondayOf("2030-01-13"), "2030-01-07");
  assert.equal(mondayOf("2030-01-07"), "2030-01-07");
  assert.equal(addDays("2030-01-31", 1), "2030-02-01");
  assert.deepEqual(slotsFor("2030-01-11"), ["dinner"]);
  assert.deepEqual(slotsFor("2030-01-12"), ["breakfast", "lunch", "dinner"]);
});

test("steps survive the round trip to the database", () => {
  for (const s of [
    { title: "Cook", text: "a\nb" },
    { title: "", text: "a\nb" },
  ])
    assert.deepEqual(stepFromDb(stepToDb(s)), s);
});
