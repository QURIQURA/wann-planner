import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  addDays,
  ingredientsFromDb,
  isHelloFreshUrl,
  mondayIndex,
  mondayOf,
  prepItemsFor,
  stepFromDb,
  stepToDb,
  type MealSlot,
  type ParsedRecipe,
  type PrepGroup,
  type RecipeIngredient,
  type RecipeStep,
} from "./recipe";

/** Family rows only: 'baby' rows in the same table belong to another plan and are never read or written here. */
const SECTION = "family";

export type Recipe = {
  id: string;
  name: string;
  servings: number;
  minutes: number | null;
  sourceUrl: string | null;
  isMealKit: boolean;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
};
export type Meal = {
  id: string;
  date: string;
  slot: MealSlot;
  name: string;
  eatingOut: boolean;
  mondayPrep: boolean;
  recipe: Recipe | null;
};
export type PrepItem = {
  id: string;
  grp: PrepGroup;
  content: string;
  mealId: string | null;
  ingredient: string | null;
  forDate: string | null;
  done: boolean;
  freeze: boolean;
};
export type NewMeal = {
  date: string;
  slot: MealSlot;
  name: string;
  eatingOut?: boolean;
  recipe?: ParsedRecipe & { sourceUrl: string | null };
};

// The generated Supabase types do not know the Issue #62 columns yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const ok = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data;
};

const toRecipe = (r: Row): Recipe => ({
  id: r.id,
  name: r.name,
  servings: r.servings,
  minutes: r.prep_time_minutes,
  sourceUrl: r.source_url,
  isMealKit: r.is_meal_kit,
  ingredients: ingredientsFromDb(r.ingredients),
  steps: (r.steps ?? []).map(stepFromDb),
});
const toMeal = (r: Row): Meal => ({
  id: r.id,
  date: r.plan_date,
  slot: r.slot,
  name: r.dish_name,
  eatingOut: !!r.eating_out,
  mondayPrep: !!r.monday_prep,
  recipe: r.croijang_recipes ? toRecipe(r.croijang_recipes) : null,
});
const toItem = (r: Row): PrepItem => ({
  id: r.id,
  grp: r.grp,
  content: r.content,
  mealId: r.meal_id,
  ingredient: r.ingredient,
  forDate: r.for_date,
  done: r.done,
  freeze: r.freeze,
});

async function fetchMeals(from: string, to: string): Promise<Meal[]> {
  const rows = ok<Row[]>(
    await db
      .from("croijang_meal_plans")
      .select("*, croijang_recipes(*)")
      .eq("section", SECTION)
      .gte("plan_date", from)
      .lte("plan_date", to)
      .order("plan_date")
      .order("created_at"),
  );
  return rows.map(toMeal);
}

/** Family meals between two dates (inclusive), e.g. for the Dashboard Weekly View. */
export function useMeals(from: string, to: string) {
  return useQuery({ queryKey: ["meals", from, to], queryFn: () => fetchMeals(from, to) });
}

const ingredientToDb = (i: RecipeIngredient) => ({ id: i.name, category: "Other", ...i });

async function saveRecipe(r: NonNullable<NewMeal["recipe"]>): Promise<string> {
  if (r.sourceUrl) {
    // The same menu again: keep the user's own step and prep changes.
    const [old] = ok<Row[]>(
      await db
        .from("croijang_recipes")
        .select("id")
        .eq("source_url", r.sourceUrl)
        .order("created_at")
        .limit(1),
    );
    if (old) return old.id;
  }
  const kit = !!r.sourceUrl && isHelloFreshUrl(r.sourceUrl);
  return ok<Row>(
    await db
      .from("croijang_recipes")
      .insert({
        name: r.name,
        servings: r.servings,
        prep_time_minutes: r.minutes,
        source_url: r.sourceUrl,
        is_meal_kit: kit,
        meal_kit_brand: kit ? "HelloFresh" : null,
        ingredients: r.ingredients.map(ingredientToDb),
        steps: r.steps.map(stepToDb),
      })
      .select("id")
      .single(),
  ).id;
}

async function addPrepItems(mealId: string, date: string, ingredients: RecipeIngredient[]) {
  const rows = prepItemsFor(ingredients, mondayIndex(date)).map((p, n) => ({
    ...p,
    meal_id: mealId,
    prep_date: mondayOf(date),
    for_date: date,
    sort_order: n,
  }));
  if (rows.length) ok(await db.from("croijang_meal_prep_items").insert(rows));
}

/** One Mon–Sun week: its menus, its Monday prep list and every change to them. */
export function useMealWeek(monday: string) {
  const qc = useQueryClient();
  const meals = useMeals(monday, addDays(monday, 6));
  const prep = useQuery({
    queryKey: ["meal-prep", monday],
    queryFn: async () =>
      ok<Row[]>(
        await db
          .from("croijang_meal_prep_items")
          .select("*")
          .eq("prep_date", monday)
          .order("for_date", { nullsFirst: false })
          .order("sort_order")
          .order("created_at"),
      ).map(toItem),
  });
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["meals"] }),
      qc.invalidateQueries({ queryKey: ["meal-prep"] }),
    ]);
  const options = {
    onSettled: refresh,
    onError: (e: Error) => toast.error(`저장하지 못했어요: ${e.message}`),
  };

  const addMeal = useMutation({
    ...options,
    mutationFn: async (m: NewMeal) => {
      const recipe_id = m.recipe ? await saveRecipe(m.recipe) : null;
      ok(
        await db.from("croijang_meal_plans").insert({
          section: SECTION,
          plan_date: m.date,
          slot: m.slot,
          dish_name: m.name,
          recipe_id,
          ...(m.eatingOut ? { eating_out: true } : {}),
        }),
      );
    },
  });
  const removeMeal = useMutation({
    ...options,
    mutationFn: async (m: Meal) =>
      ok(await db.from("croijang_meal_plans").delete().eq("id", m.id).eq("section", SECTION)),
  });
  const setMondayPrep = useMutation({
    ...options,
    mutationFn: async ({ meal, on }: { meal: Meal; on: boolean }) => {
      ok(
        await db
          .from("croijang_meal_plans")
          .update({ monday_prep: on, updated_at: new Date().toISOString() })
          .eq("id", meal.id),
      );
      ok(await db.from("croijang_meal_prep_items").delete().eq("meal_id", meal.id));
      if (on && meal.recipe) await addPrepItems(meal.id, meal.date, meal.recipe.ingredients);
    },
  });
  /** Fills only the empty places, so nothing already planned is replaced. */
  const copyLastWeek = useMutation({
    ...options,
    mutationFn: async () => {
      const [last, now] = await Promise.all([
        fetchMeals(addDays(monday, -7), addDays(monday, -1)),
        fetchMeals(monday, addDays(monday, 6)),
      ]);
      const taken = new Set(now.map((m) => m.date + m.slot));
      const todo = last.filter((m) => !taken.has(addDays(m.date, 7) + m.slot));
      for (const m of todo) {
        const date = addDays(m.date, 7);
        const row = ok<Row>(
          await db
            .from("croijang_meal_plans")
            .insert({
              section: SECTION,
              plan_date: date,
              slot: m.slot,
              dish_name: m.name,
              recipe_id: m.recipe?.id ?? null,
              eating_out: m.eatingOut,
              monday_prep: m.mondayPrep,
            })
            .select("id")
            .single(),
        );
        if (m.mondayPrep && m.recipe) await addPrepItems(row.id, date, m.recipe.ingredients);
      }
      return todo.length;
    },
    onSuccess: (n: number) => {
      toast(n ? `지난주 메뉴 ${n}개를 복사했어요.` : "복사할 메뉴가 없어요.");
    },
  });
  const addItem = useMutation({
    ...options,
    mutationFn: async (i: { grp: PrepGroup; content: string }) =>
      ok(
        await db
          .from("croijang_meal_prep_items")
          .insert({ ...i, prep_date: monday, sort_order: 1000 }),
      ),
  });
  const updateItem = useMutation({
    ...options,
    mutationFn: async ({
      id,
      ...patch
    }: { id: string } & Partial<Pick<PrepItem, "done" | "freeze" | "content">>) =>
      ok(
        await db
          .from("croijang_meal_prep_items")
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq("id", id),
      ),
    // Ticking boxes in the kitchen should react at once.
    onMutate: ({ id, ...patch }) => {
      qc.setQueryData<PrepItem[]>(["meal-prep", monday], (old) =>
        old?.map((i) => (i.id === id ? { ...i, ...patch } : i)),
      );
    },
  });
  const removeItem = useMutation({
    ...options,
    mutationFn: async (id: string) =>
      ok(await db.from("croijang_meal_prep_items").delete().eq("id", id)),
  });
  const updateIngredients = useMutation({
    ...options,
    mutationFn: async ({
      recipeId,
      ingredients,
    }: {
      recipeId: string;
      ingredients: RecipeIngredient[];
    }) =>
      ok(
        await db
          .from("croijang_recipes")
          .update({
            ingredients: ingredients.map(ingredientToDb),
            updated_at: new Date().toISOString(),
          })
          .eq("id", recipeId),
      ),
    onMutate: ({ recipeId, ingredients }) => {
      qc.setQueriesData<Meal[]>({ queryKey: ["meals"] }, (old) =>
        old?.map((m) =>
          m.recipe?.id === recipeId ? { ...m, recipe: { ...m.recipe, ingredients } } : m,
        ),
      );
    },
  });
  const addToShopping = useMutation({
    mutationFn: async ({ titles, date }: { titles: string[]; date: string }) => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("다시 로그인해 주세요.");
      const user_id = data.user.id;
      ok(
        await supabase.from("planner_tasks").insert(
          titles.map((title) => ({
            user_id,
            title,
            due_date: date,
            recurrence: "none",
            is_shopping: true,
            category_ids: [],
          })),
        ),
      );
      return titles.length;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      toast(`Shopping List 오늘 칸에 ${n}개 넣었어요.`);
    },
    onError: options.onError,
  });

  return {
    meals,
    prep,
    addMeal,
    removeMeal,
    setMondayPrep,
    copyLastWeek,
    addItem,
    updateItem,
    removeItem,
    updateIngredients,
    addToShopping,
  };
}
