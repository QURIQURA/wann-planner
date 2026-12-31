import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { todayLocalStr } from "@/lib/wann-data";
import {
  amountLabel,
  PREP_GROUPS,
  shortDate,
  type PrepGroup,
  type RecipeIngredient,
} from "@/lib/meals/recipe";
import type { Meal, PrepItem, Recipe, useMealWeek } from "@/lib/meals/use-meals";

type Week = ReturnType<typeof useMealWeek>;

/** One menu: what to do and which ingredients to take out, step by step. */
export function RecipeView({
  meal,
  recipe,
  items,
  week,
  onBack,
}: {
  meal: Meal;
  recipe: Recipe;
  items: PrepItem[];
  week: Week;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<"steps" | "all">("steps");
  // Ticks while cooking; they start empty each time the menu is opened.
  const [used, setUsed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setUsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const prepped = new Set(
    items.filter((i) => i.mealId === meal.id && i.done && i.ingredient).map((i) => i.ingredient),
  );
  const loose = recipe.ingredients.filter((i) => !i.steps.length);

  const line = (i: RecipeIngredient, step: number) => {
    const first = step < 0 || Math.min(...i.steps) === step;
    const key = `${step}:${i.name}`;
    const done = prepped.has(i.name) || used.has(key);
    return (
      <li key={key}>
        <label className="flex items-start gap-2 text-sm py-0.5 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 accent-foreground"
            checked={done}
            disabled={prepped.has(i.name)}
            onChange={() => toggle(key)}
          />
          <span
            className={`min-w-0 break-words ${done ? "line-through text-muted-foreground" : ""}`}
          >
            {i.name}
          </span>
          <span className="ml-auto pl-2 text-xs text-muted-foreground whitespace-nowrap leading-5">
            {first ? amountLabel(i) : `from step ${Math.min(...i.steps) + 1}`}
          </span>
        </label>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft size={14} />
        Week · {shortDate(meal.date)}
      </button>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-xl font-medium">{recipe.name}</h2>
        {recipe.sourceUrl && (
          <a
            href={recipe.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] px-1.5 py-0.5"
            style={{ background: "#E3EED6", color: "#3F6B16" }}
          >
            HelloFresh ↗
          </a>
        )}
        <span className="text-sm text-muted-foreground">
          {[recipe.minutes && `${recipe.minutes} min`, `${recipe.servings} serves`]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <label className="sm:ml-auto flex items-center gap-2 text-sm border border-border px-3 py-1 cursor-pointer">
          <input
            type="checkbox"
            className="accent-foreground"
            checked={meal.mondayPrep}
            disabled={week.setMondayPrep.isPending}
            onChange={(e) => week.setMondayPrep.mutate({ meal, on: e.target.checked })}
          />
          Monday prep
        </label>
      </div>
      <div role="tablist" className="inline-flex border border-foreground text-sm">
        {(
          [
            ["steps", "By step"],
            ["all", "All ingredients"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`px-3 py-1 ${tab === id ? "bg-foreground text-background" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "all" ? (
        <AllIngredients recipe={recipe} meal={meal} week={week} />
      ) : (
        <ol className="card-flat divide-y divide-border">
          {loose.length > 0 && (
            <li className="p-4 grid gap-3 md:grid-cols-[170px_280px_1fr]">
              <p className="text-sm font-medium">Not in a step</p>
              <ul>{loose.map((i) => line(i, -1))}</ul>
              <p className="text-sm text-muted-foreground">
                어느 단계에 쓰는지 찾지 못한 재료예요. All ingredients에서 단계를 골라 주세요.
              </p>
            </li>
          )}
          {recipe.steps.map((s, n) => {
            const here = recipe.ingredients.filter((i) => i.steps.includes(n));
            const ready = here.filter((i) => prepped.has(i.name) && Math.min(...i.steps) === n);
            return (
              <li
                key={n}
                className="p-4 grid gap-3 md:grid-cols-[170px_280px_1fr]"
                style={ready.length ? { background: "#FAF3E3" } : undefined}
              >
                <div>
                  <p className="text-xl font-medium leading-tight">{n + 1}</p>
                  {s.title && <p className="text-sm font-medium mt-1">{s.title}</p>}
                </div>
                <ul>{here.map((i) => line(i, n))}</ul>
                <div className="space-y-2 text-sm">
                  {ready.length > 0 && (
                    <p>
                      <span className="text-[11px] bg-foreground text-background px-1.5 py-0.5 mr-2">
                        Prepped Monday
                      </span>
                      {ready.map((i) => i.name).join(", ")}
                    </p>
                  )}
                  {s.text.split("\n").map((t, k) => (
                    <p key={k}>{t}</p>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** Correct the step and prep guesses, and send chosen ingredients to the Shopping List. */
function AllIngredients({ recipe, meal, week }: { recipe: Recipe; meal: Meal; week: Week }) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const change = (at: number, patch: Partial<RecipeIngredient>) =>
    week.updateIngredients.mutate({
      recipeId: recipe.id,
      ingredients: recipe.ingredients.map((i, n) => (n === at ? { ...i, ...patch } : i)),
    });
  return (
    <div className="card-flat p-4 space-y-3">
      <ul className="divide-y divide-border">
        {recipe.ingredients.map((i, at) => (
          <li key={at} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            <label className="flex items-start gap-2 min-w-0 basis-full md:basis-72 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 accent-foreground"
                aria-label={`Shopping: ${i.name}`}
                checked={picked.has(at)}
                onChange={() =>
                  setPicked((p) => {
                    const next = new Set(p);
                    if (!next.delete(at)) next.add(at);
                    return next;
                  })
                }
              />
              <span className="min-w-0 break-words">
                {i.name}{" "}
                <span className="text-xs text-muted-foreground">
                  {amountLabel(i)}
                  {i.pantry && " · not in box"}
                </span>
              </span>
            </label>
            <span
              className="flex items-center gap-1"
              role="group"
              aria-label={`Steps using ${i.name}`}
            >
              <span className="text-xs text-muted-foreground mr-1">Step</span>
              {recipe.steps.map((_, n) => {
                const on = i.steps.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      change(at, {
                        steps: on
                          ? i.steps.filter((s) => s !== n)
                          : [...i.steps, n].sort((a, b) => a - b),
                      })
                    }
                    className={`w-6 h-6 text-xs border ${on ? "bg-foreground text-background border-foreground" : "border-border text-muted-foreground"}`}
                  >
                    {n + 1}
                  </button>
                );
              })}
            </span>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Monday
              <select
                value={i.prep ?? ""}
                aria-label={`Monday prep group for ${i.name}`}
                onChange={(e) => change(at, { prep: (e.target.value || null) as PrepGroup | null })}
                className="border border-border bg-background p-1 text-foreground"
              >
                <option value="">–</option>
                {PREP_GROUPS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          disabled={!picked.size || week.addToShopping.isPending}
          onClick={() =>
            week.addToShopping.mutate(
              {
                titles: [...picked].map((n) =>
                  [recipe.ingredients[n].name, amountLabel(recipe.ingredients[n])]
                    .filter(Boolean)
                    .join(" "),
                ),
                date: todayLocalStr(),
              },
              { onSuccess: () => setPicked(new Set()) },
            )
          }
          className="border border-foreground px-3 py-1.5 disabled:opacity-40"
        >
          Add {picked.size || ""} to Shopping List
        </button>
        {meal.mondayPrep && (
          <span className="text-muted-foreground">
            Monday 구분을 바꿨으면 Monday prep 체크를 껐다 켜면 목록에 반영돼요.
          </span>
        )}
      </div>
    </div>
  );
}
