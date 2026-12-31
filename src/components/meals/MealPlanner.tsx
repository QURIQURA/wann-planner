import { useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { useChildcareSync } from "@/lib/use-childcare-sync";
import { formatHour, shiftsOnDate } from "@/lib/hyatt-shifts";
import { todayLocalStr } from "@/lib/wann-data";
import { importRecipe } from "@/lib/meals/import-recipe";
import {
  addDays,
  findHelloFreshUrl,
  parseRecipeText,
  PREP_GROUPS,
  shortDate,
  SLOT_LABEL,
  slotsFor,
  type MealSlot,
} from "@/lib/meals/recipe";
import { useMealWeek, type Meal } from "@/lib/meals/use-meals";
import { MondayPrep } from "./MondayPrep";
import { RecipeView } from "./RecipeView";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Meal tab of Care & Meal: the family's week (Mon–Sun) and its Monday prep list (Issue #62). */
export function MealPlanner({
  monday,
  onMondayChange,
}: {
  monday: string;
  onMondayChange: (monday: string) => void;
}) {
  const today = todayLocalStr();
  const week = useMealWeek(monday);
  const care = useChildcareSync();
  const [openId, setOpenId] = useState<string | null>(null);
  const meals = week.meals.data ?? [];
  const items = week.prep.data ?? [];
  const open = meals.find((m) => m.id === openId);

  if (open?.recipe)
    return (
      <RecipeView
        meal={open}
        recipe={open.recipe}
        items={items}
        week={week}
        onBack={() => setOpenId(null)}
      />
    );

  const days = DAYS.map((label, i) => ({ label, date: addDays(monday, i) }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          aria-label="Previous week"
          onClick={() => onMondayChange(addDays(monday, -7))}
          className="border border-border p-1.5 hover:bg-muted"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="tabular-nums">
          {shortDate(monday)} – {shortDate(addDays(monday, 6))}
        </span>
        <button
          type="button"
          aria-label="Next week"
          onClick={() => onMondayChange(addDays(monday, 7))}
          className="border border-border p-1.5 hover:bg-muted"
        >
          <ChevronRight size={14} />
        </button>
        <button
          type="button"
          disabled={week.copyLastWeek.isPending}
          onClick={() => week.copyLastWeek.mutate()}
          className="border border-border px-3 py-1 text-xs hover:bg-muted disabled:opacity-50 ml-auto"
        >
          Copy last week
        </button>
      </div>
      {week.meals.error && (
        <p role="alert" className="text-sm text-red-600">
          식단을 불러오지 못했어요: {week.meals.error.message}
        </p>
      )}
      <div className="grid gap-2 md:grid-cols-4 xl:grid-cols-7">
        {days.map(({ label, date }) => {
          const shifts = care.ready
            ? shiftsOnDate(date, care.workWeeklyOn(date), care.workOverrides)
            : [];
          return (
            <section
              key={date}
              aria-label={`${label} ${shortDate(date)}`}
              className={`card-flat p-3 flex flex-col gap-2 min-w-0 ${date === today ? "border-2 border-foreground" : ""}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="label-caps font-medium">
                  {label}
                  {label === "Mon" ? " · Prep" : ""}
                </span>
                <span className="text-xs text-muted-foreground">{shortDate(date)}</span>
              </div>
              {shifts.map((s) => (
                <span
                  key={s.start}
                  className="self-start text-[11px] px-1.5 text-white"
                  style={{ background: "#3070C7" }}
                >
                  Hyatt {formatHour(s.start)}–{formatHour(s.end)}
                </span>
              ))}
              {slotsFor(date).map((slot, n, all) => (
                <div
                  key={slot}
                  className={`flex flex-col gap-1.5 ${all.length > 1 && n > 0 ? "border-t border-border pt-2" : ""} ${all.length === 1 ? "flex-1" : ""}`}
                >
                  {all.length > 1 && (
                    <span className="text-[11px] text-muted-foreground">{SLOT_LABEL[slot]}</span>
                  )}
                  {meals
                    .filter((m) => m.slot === slot && m.date === date)
                    .map((m) => (
                      <MealCard key={m.id} meal={m} week={week} onOpen={() => setOpenId(m.id)} />
                    ))}
                  {!week.meals.isPending &&
                    !meals.some((m) => m.slot === slot && m.date === date) && (
                      <AddMeal date={date} slot={slot} week={week} />
                    )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
      <MondayPrep
        monday={monday}
        items={items}
        loading={week.prep.isPending}
        error={week.prep.error}
        week={week}
      />
    </div>
  );
}

type Week = ReturnType<typeof useMealWeek>;

function MealCard({ meal, week, onOpen }: { meal: Meal; week: Week; onOpen: () => void }) {
  const { recipe } = meal;
  const groups = PREP_GROUPS.filter((g) => recipe?.ingredients.some((i) => i.prep === g.id));
  const remove = () => {
    if (
      window.confirm(
        `"${meal.name}"을(를) 이 날에서 지울까요?${meal.mondayPrep ? " Monday prep에 넣은 재료도 함께 지워져요." : ""}`,
      )
    )
      week.removeMeal.mutate(meal);
  };
  return (
    <div className="flex flex-col gap-1.5 flex-1">
      <div className="flex items-start gap-1">
        {recipe ? (
          <button
            type="button"
            onClick={onOpen}
            className="text-left text-sm font-medium leading-snug underline-offset-2 hover:underline min-w-0 break-words flex-1"
          >
            {meal.name}
          </button>
        ) : (
          <span className="text-sm font-medium leading-snug min-w-0 break-words flex-1">
            {meal.name}
          </span>
        )}
        <button
          type="button"
          aria-label={`Remove ${meal.name}`}
          onClick={remove}
          className="text-muted-foreground hover:text-foreground p-0.5"
        >
          <X size={13} />
        </button>
      </div>
      {recipe?.isMealKit && recipe.sourceUrl && (
        <a
          href={recipe.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="self-start text-[11px] px-1.5 py-0.5"
          style={{ background: "#E3EED6", color: "#3F6B16" }}
        >
          HelloFresh ↗
        </a>
      )}
      {!recipe?.isMealKit && (
        <span className="self-start text-[11px] px-1.5 py-0.5 bg-muted text-muted-foreground">
          {meal.eatingOut ? "Eating out" : "Own menu"}
        </span>
      )}
      {recipe?.minutes && (
        <span className="text-xs text-muted-foreground">{recipe.minutes} min</span>
      )}
      {!meal.eatingOut && (
        <label className="mt-auto pt-2 border-t border-border flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            className="accent-foreground"
            checked={meal.mondayPrep}
            disabled={week.setMondayPrep.isPending}
            onChange={(e) => week.setMondayPrep.mutate({ meal, on: e.target.checked })}
          />
          Monday prep
          <span className="ml-auto flex gap-1">
            {groups.map((g) => (
              <i
                key={g.id}
                title={g.label}
                className="w-2 h-2 rounded-full"
                style={{ background: g.color }}
              />
            ))}
          </span>
        </label>
      )}
    </div>
  );
}

/** Empty place: type a menu, paste a HelloFresh link, or paste a whole recipe. */
function AddMeal({ date, slot, week }: { date: string; slot: MealSlot; week: Week }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [long, setLong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setOpen(false);
    setText("");
    setLong(false);
    setError(null);
  };

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Add ${SLOT_LABEL[slot].toLowerCase()} ${shortDate(date)}`}
        className="text-left text-xs text-muted-foreground hover:text-foreground py-1"
      >
        + Add menu or link
      </button>
    );

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const url = findHelloFreshUrl(value);
      // A pasted recipe may mention its link too, so the long form always reads the text itself.
      if (url && !long) {
        const recipe = await importRecipe({ data: { url } });
        await week.addMeal.mutateAsync({
          date,
          slot,
          name: recipe.name,
          recipe: { ...recipe, sourceUrl: url },
        });
        toast(
          `${recipe.name}: 재료 ${recipe.ingredients.length}개, 조리 ${recipe.steps.length}단계를 읽었어요.`,
        );
      } else if (long) {
        const recipe = parseRecipeText(value);
        if (!recipe)
          throw new Error("첫 줄에 메뉴 이름, 그 아래 '재료'와 '만드는 법' 줄을 넣어 주세요.");
        await week.addMeal.mutateAsync({
          date,
          slot,
          name: recipe.name,
          recipe: { ...recipe, sourceUrl: url },
        });
      } else {
        await week.addMeal.mutateAsync({ date, slot, name: value });
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {long ? (
        <textarea
          autoFocus
          rows={7}
          aria-label="Recipe text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"메뉴 이름\n재료\n…\n만드는 법\n…"}
          className="w-full border border-border bg-background p-1.5 text-xs"
        />
      ) : (
        <input
          autoFocus
          aria-label="Menu or HelloFresh link"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
            if (e.key === "Escape") close();
          }}
          placeholder="메뉴 또는 HelloFresh 링크"
          className="w-full border border-border bg-background p-1.5 text-xs"
        />
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs items-center">
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="bg-foreground text-background px-2.5 py-1 disabled:opacity-50"
        >
          {busy ? "Reading…" : "Add"}
        </button>
        {!long && (
          <button
            type="button"
            onClick={() => {
              setLong(true);
              setError(null);
            }}
            className="underline"
          >
            Paste recipe
          </button>
        )}
        {!long && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              week.addMeal.mutate({ date, slot, name: text.trim() || "외식", eatingOut: true });
              close();
            }}
            className="underline"
          >
            Eating out
          </button>
        )}
        <button type="button" onClick={close} className="underline text-muted-foreground">
          Cancel
        </button>
      </div>
    </form>
  );
}
