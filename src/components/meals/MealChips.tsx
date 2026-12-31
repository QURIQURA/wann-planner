import type { Meal } from "@/lib/meals/use-meals";

const SHORT = { breakfast: "B", lunch: "L", dinner: "D" } as const;
const ORDER = ["breakfast", "lunch", "dinner"];

/** The day's family menus, next to CareShiftChips in the Dashboard Weekly View. */
export function MealChips({ date, meals }: { date: string; meals: Meal[] }) {
  return (
    <>
      {meals
        .filter((m) => m.date === date)
        .sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot))
        .map((m) => (
          <span
            key={m.id}
            title={`${m.slot}: ${m.name}`}
            className="text-[9px] px-0.5 sm:px-1 leading-tight break-words sm:truncate border border-border bg-background"
          >
            {SHORT[m.slot]} · {m.name}
          </span>
        ))}
    </>
  );
}
