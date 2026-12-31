/**
 * Care & Meal (Issue #62): pure recipe helpers. No imports, so the unit tests
 * run straight in Node. Reads a HelloFresh recipe page (or pasted text), works
 * out which ingredient belongs to which cooking step, and which ones can be
 * prepared on Monday. Both guesses are only defaults: the user can change them.
 */
export type PrepGroup = "rice" | "meat" | "starch" | "other";
export const PREP_GROUPS: { id: PrepGroup; label: string; color: string }[] = [
  { id: "rice", label: "Rice", color: "#D9A441" },
  { id: "meat", label: "Meat · marinade", color: "#C0604D" },
  { id: "starch", label: "Starchy veg · slow cook", color: "#7E9A6B" },
  { id: "other", label: "Other", color: "#9A9892" },
];

export type RecipeIngredient = {
  name: string;
  quantity: number | null;
  unit: string;
  /** Step indexes (0-based) that use it. */
  steps: number[];
  /** Monday prep group, or null when it is not prepared ahead. */
  prep: PrepGroup | null;
  /** Not in the HelloFresh box (oil, butter, …). */
  pantry: boolean;
};
export type RecipeStep = { title: string; text: string };
export type ParsedRecipe = {
  name: string;
  minutes: number | null;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
};

// ── Links ──────────────────────────────────────────

const HOST =
  /^(www\.)?hellofresh\.(com\.au|com|co\.nz|co\.uk|ie|ca|de|at|ch|fr|be|nl|lu|se|dk|no|it|es)$/;

export function isHelloFreshUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.port && !u.username && HOST.test(u.hostname);
  } catch {
    return false;
  }
}

/** First HelloFresh link in what was pasted (phone "Share" adds text around it), without tracking. */
export function findHelloFreshUrl(text: string): string | null {
  for (const m of text.matchAll(/(?:https?:\/\/)?(?:www\.)?hellofresh\.[^\s<>"')]+/gi)) {
    const url = "https://" + m[0].replace(/^https?:\/\//i, "");
    if (isHelloFreshUrl(url)) {
      const u = new URL(url);
      return u.origin + u.pathname.replace(/\/$/, "");
    }
  }
  return null;
}

// ── Text helpers ───────────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
};

export function htmlToText(html: string): string {
  return html
    .replace(/<\s*(br|\/p|\/li|\/div)\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (all, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .split("\n")
    .map((l) =>
      l
        .replace(/\s+/g, " ")
        .replace(/^[•·*-]\s*/, "")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

export function isoMinutes(v: unknown): number | null {
  const m = typeof v === "string" ? v.match(/^PT(?:(\d+)H)?(?:(\d+)M)?/) : null;
  const n = m ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : 0;
  return n > 0 ? n : null;
}

const FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
};
const UNITS =
  "packets?|sachets?|pack|g|kg|ml|l|tbsp|tsp|tablespoons?|teaspoons?|cups?|cloves?|cans?|tins?|bunch(?:es)?|bags?|drizzle|pinch|piece|pieces|unit|units|slices?|knob|개|컵|큰술|작은술|쪽|봉지|팩|줌|대|장|공기";

/** "330 g Chicken breast" → quantity, unit and name. Unknown shapes keep the whole line as the name. */
export function parseIngredientLine(
  line: string,
): Pick<RecipeIngredient, "name" | "quantity" | "unit"> {
  const s = line
    .replace(/^[•·*-]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = s.match(
    new RegExp(`^(\\d+(?:[./]\\d+)?|[½¼¾⅓⅔])\\s*(?:(${UNITS})\\.?(?=\\s))?\\s*(.+)$`, "i"),
  );
  if (!m) return { name: s, quantity: null, unit: "" };
  const [a, b] = m[1].split("/");
  const quantity = FRACTIONS[m[1]] ?? (b ? Number(a) / Number(b) : Number(a));
  return {
    name: m[3].trim(),
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : null,
    unit: (m[2] ?? "").toLowerCase(),
  };
}

export function amountLabel(i: Pick<RecipeIngredient, "quantity" | "unit">): string {
  if (i.quantity == null) return i.unit;
  const q = Math.round(i.quantity * 100) / 100;
  return i.unit && !/^units?$/.test(i.unit) ? `${q} ${i.unit}` : `${q}`;
}

// ── Defaults the user can change ───────────────────

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1)
    .map((w) =>
      /[a-z]/.test(w)
        ? w
            .replace(/ies$/, "y")
            .replace(/(ch|sh|x|ss|o)es$/, "$1")
            .replace(/([^s])s$/, "$1")
        : w,
    );

/** Words that describe an ingredient but do not identify it. */
const WEAK = new Set([
  "baby",
  "fresh",
  "mix",
  "mixed",
  "sauce",
  "paste",
  "seasoning",
  "blend",
  "sachet",
  "packet",
  "style",
  "large",
  "small",
  "red",
  "green",
  "brown",
  "white",
  "black",
  "sweet",
  "dried",
  "ground",
  "the",
  "and",
  "of",
  "with",
  "olive",
  "leave",
  "leaf",
]);

/** Steps whose text mentions the ingredient: full name, else its last telling word ("chicken breast" → "chicken"). */
export function matchSteps(name: string, steps: RecipeStep[]): number[] {
  const n = words(name);
  if (!n.length) return [];
  const texts = steps.map((s) => ` ${words(`${s.title} ${s.text}`).join(" ")} `);
  const having = (phrase: string) =>
    texts.flatMap((t, i) => (t.includes(` ${phrase} `) ? [i] : []));
  const full = having(n.join(" "));
  const strong = n.filter((w) => !WEAK.has(w));
  // The food itself ("chicken") also matches later steps that shorten the name.
  const meat = strong.find((w) => MEAT.test(w));
  if (meat) return [...new Set([...full, ...having(meat)])].sort((a, b) => a - b);
  if (full.length) return full;
  for (let len = n.length - 1; len >= 2; len--) {
    for (let at = 0; at + len <= n.length; at++) {
      const hit = having(n.slice(at, at + len).join(" "));
      if (hit.length) return hit;
    }
  }
  for (const w of strong.slice().reverse()) {
    const hit = having(w);
    if (hit.length) return hit;
  }
  // Korean has no spaces before particles ("감자를"), so look for the word inside the text.
  if (/[가-힣]/.test(name))
    return steps.flatMap((s, i) => (s.text.includes(n[n.length - 1]) ? [i] : []));
  return [];
}

const MEAT =
  /\b(chicken|beef|pork|lamb|turkey|duck|mince|steak|bacon|salmon|barramundi|fish|prawns?|veal|sausages?|chorizo)\b|닭|소고기|돼지|불고기|삼겹|갈비|양고기|오리|연어|새우/i;
const NOT_MEAT = /stock|seasoning|spice|salt|sauce|gravy|bouillon|육수/i;
const RICE = /\b(rice|quinoa|freekeh|barley|bulgur|farro)\b|쌀|현미|잡곡/i;
const NOT_RICE = /vinegar|noodle|paper|wine|flour|bran|cracker|쌀국수|쌀가루/i;
const STARCH =
  /\b(potato(es)?|kumara|pumpkin|parsnips?|beetroots?|carrots?|taro|cassava|yams?)\b|감자|고구마|호박|당근|연근|우엉|비트/i;
const NOT_STARCH = /starch|bun|chips|crisps|flour|애호박|전분/i;
const RUB = /seasoning|spice|blend|marinade|\brub\b|양념|marinating/i;

export function prepGroupFor(name: string): PrepGroup | null {
  if (RICE.test(name) && !NOT_RICE.test(name)) return "rice";
  if (MEAT.test(name) && !NOT_MEAT.test(name)) return "meat";
  if (STARCH.test(name) && !NOT_STARCH.test(name)) return "starch";
  return null;
}

type RawIngredient = Pick<RecipeIngredient, "name" | "quantity" | "unit"> & { pantry?: boolean };

export function withDefaults(raw: RawIngredient[], steps: RecipeStep[]): RecipeIngredient[] {
  return raw.map((i) => ({
    ...i,
    pantry: !!i.pantry,
    steps: matchSteps(i.name, steps),
    prep: prepGroupFor(i.name),
  }));
}

// ── HelloFresh page ────────────────────────────────

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const parse = (t: string): unknown => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

function scripts(html: string, attr: RegExp): unknown[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((m) => attr.test(m[1]))
    .map((m) => parse(m[2]));
}

function findDeep(v: unknown, ok: (o: Json) => boolean, depth = 0): Json | null {
  if (!v || typeof v !== "object" || depth > 12) return null;
  if (isObj(v) && ok(v)) return v;
  for (const c of Object.values(v)) {
    const hit = findDeep(c, ok, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** Amounts are mostly numbers, sometimes text such as "1¼": keep that text with the unit rather than lose it. */
function pageAmount(amount: unknown, unit: string): Pick<RecipeIngredient, "quantity" | "unit"> {
  const n = typeof amount === "string" ? (FRACTIONS[amount.trim()] ?? Number(amount)) : amount;
  if (typeof n === "number" && n > 0) return { quantity: n, unit };
  return {
    quantity: null,
    unit: typeof amount === "string" && n !== 0 ? `${amount.trim()} ${unit}`.trim() : "",
  };
}

/** Null when the page is not a recipe page. */
export function parseRecipeHtml(html: string, servings = 2): ParsedRecipe | null {
  const ld = findDeep(scripts(html, /application\/ld\+json/i), (o) =>
    list(o["@type"]).concat(o["@type"]).includes("Recipe"),
  );
  const data = findDeep(
    scripts(html, /__NEXT_DATA__/),
    (o) => Array.isArray(o.steps) && Array.isArray(o.ingredients) && Array.isArray(o.yields),
  );
  const name = htmlToText(str(ld?.name) || str(data?.name));

  const dataSteps = list(data?.steps)
    .filter(isObj)
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
  const steps: RecipeStep[] = (dataSteps.length ? dataSteps : list(ld?.recipeInstructions))
    .map((s) => {
      if (typeof s === "string") return { title: "", text: htmlToText(s) };
      const o = s as Json;
      const caption = list(o.images)
        .filter(isObj)
        .map((i) => str(i.caption))
        .find(Boolean);
      return {
        title: htmlToText(caption ?? str(o.name)),
        text: htmlToText(str(o.instructions) || str(o.text)),
      };
    })
    .filter((s) => s.text);

  const yields = list(data?.yields).filter(isObj);
  const chosen = yields.find((y) => y.yields === servings) ?? yields[0];
  const byId = new Map(
    list(data?.ingredients)
      .filter(isObj)
      .map((i) => [i.id, i]),
  );
  const raw: RawIngredient[] = list(chosen?.ingredients)
    .filter(isObj)
    .flatMap((y) => {
      const i = byId.get(y.id);
      if (!i) return [];
      return [
        {
          name: htmlToText(str(i.name)),
          ...pageAmount(y.amount, str(y.unit)),
          pantry: i.shipped === false,
        },
      ];
    });
  const ingredients = raw.length
    ? raw
    : list(ld?.recipeIngredient)
        .map(str)
        .filter(Boolean)
        .map((l) => parseIngredientLine(htmlToText(l)));
  if (!name || !steps.length || !ingredients.length) return null;
  return {
    name,
    minutes: isoMinutes(ld?.totalTime) ?? isoMinutes(data?.prepTime) ?? isoMinutes(data?.totalTime),
    servings: Number(raw.length ? chosen?.yields : ld?.recipeYield) || servings,
    ingredients: withDefaults(ingredients, steps),
    steps,
  };
}

// ── Pasted text (fallback) ─────────────────────────

const INGREDIENTS_HEAD = /^(ingredients?|재료)\b.{0,20}$|^재료.{0,10}$/i;
const STEPS_HEAD =
  /^(method|instructions?|directions?|steps|preparation)\b.{0,20}$|^(만드는 ?법|조리 ?(법|순서|방법)?|순서).{0,10}$/i;

/** First line = name, then an "Ingredients / 재료" part and a "Method / 만드는 법" part. */
export function parseRecipeText(text: string): ParsedRecipe | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const at = lines.findIndex((l) => INGREDIENTS_HEAD.test(l));
  const methodAt = lines.findIndex((l) => STEPS_HEAD.test(l));
  if (at < 0 && methodAt < 0) return null;
  const heads = [at, methodAt].filter((i) => i >= 0);
  if (Math.min(...heads) === 0) return null;
  const section = (from: number) =>
    from < 0 ? [] : lines.slice(from + 1, heads.find((h) => h > from) ?? lines.length);
  const steps = section(methodAt)
    .map((l) => ({ title: "", text: l.replace(/^(step\s*)?\d+\s*[.):]\s*/i, "") }))
    .filter((s) => s.text);
  const ingredients = section(at).map(parseIngredientLine);
  return {
    name: lines[0],
    minutes: null,
    servings: 2,
    ingredients: withDefaults(ingredients, steps),
    steps,
  };
}

// ── Database shape (croijang_recipes.steps is text[]) ──

export const stepToDb = (s: RecipeStep) => (s.title ? `${s.title}\n${s.text}` : `\n${s.text}`);
export function stepFromDb(raw: string): RecipeStep {
  const i = raw.indexOf("\n");
  return i < 0 ? { title: "", text: raw } : { title: raw.slice(0, i), text: raw.slice(i + 1) };
}
export function ingredientsFromDb(v: unknown): RecipeIngredient[] {
  return list(v)
    .filter(isObj)
    .map((o) => ({
      name: str(o.name),
      quantity: typeof o.quantity === "number" ? o.quantity : null,
      unit: str(o.unit),
      steps: list(o.steps).filter((n): n is number => typeof n === "number"),
      prep: PREP_GROUPS.some((g) => g.id === o.prep) ? (o.prep as PrepGroup) : null,
      pantry: o.pantry === true,
    }));
}

// ── Monday prep ────────────────────────────────────

export type PrepDraft = { grp: PrepGroup; content: string; ingredient: string; freeze: boolean };

/** Raw meat keeps 1–2 days in the fridge (foodsafety.gov), so prepared meat for Thursday or later starts as Freeze. */
export const needsFreezing = (grp: PrepGroup, daysAfterMonday: number) =>
  grp === "meat" && daysAfterMonday > 2;

/** One list item per ingredient that can be prepared on Monday; meat takes its seasoning along. */
export function prepItemsFor(
  ingredients: RecipeIngredient[],
  daysAfterMonday: number,
): PrepDraft[] {
  let rubsUsed = false;
  return ingredients.flatMap((i) => {
    if (!i.prep) return [];
    let content = [i.name, amountLabel(i)].filter(Boolean).join(", ");
    if (i.prep === "meat" && !rubsUsed) {
      const rubs = ingredients.filter(
        (r) => r !== i && !r.prep && RUB.test(r.name) && r.steps.some((s) => i.steps.includes(s)),
      );
      if (rubs.length) {
        content += ` + ${rubs.map((r) => r.name).join(", ")}`;
        rubsUsed = true;
      }
    }
    return [
      { grp: i.prep, content, ingredient: i.name, freeze: needsFreezing(i.prep, daysAfterMonday) },
    ];
  });
}

// ── Week ───────────────────────────────────────────

export type MealSlot = "breakfast" | "lunch" | "dinner";
export const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) =>
  new Date(utc(d).getTime() + n * 86400000).toISOString().slice(0, 10);
/** 0 = Monday … 6 = Sunday. */
export const mondayIndex = (d: string) => (utc(d).getUTCDay() + 6) % 7;
export const mondayOf = (d: string) => addDays(d, -mondayIndex(d));
/** Weekdays plan dinner only; Saturday and Sunday add breakfast and lunch. */
export const slotsFor = (d: string): MealSlot[] =>
  mondayIndex(d) >= 5 ? ["breakfast", "lunch", "dinner"] : ["dinner"];
/** "4 Jan" */
export const shortDate = (d: string) =>
  utc(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
