// TEMPORARY (Issue #62): checks the real HelloFresh reader on the deployed server. Removed before review.
import { createFileRoute } from "@tanstack/react-router";
import { fetchHelloFreshRecipe } from "@/lib/meals/fetch-recipe";
import { prepItemsFor } from "@/lib/meals/recipe";
export const Route = createFileRoute("/api/hf-probe")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const slugs = (new URL(request.url).searchParams.get("slugs") ?? "").split(",").slice(0, 6);
        const out = await Promise.all(
          slugs.map(async (s) => {
            try {
              const r = await fetchHelloFreshRecipe(
                `https://www.hellofresh.com.au/recipes/${s.replace(/[^a-z0-9-]/g, "")}`,
              );
              return {
                name: r.name,
                minutes: r.minutes,
                servings: r.servings,
                steps: r.steps.map((x, i) => `${i}:${x.title}`),
                ingredients: r.ingredients.map(
                  (i) =>
                    `${i.name}|${i.quantity ?? ""} ${i.unit}|steps ${i.steps.join("+")}|${i.prep ?? "-"}|${i.pantry ? "pantry" : "box"}`,
                ),
                monday: prepItemsFor(r.ingredients, 1).map((p) => `${p.grp}: ${p.content}`),
              };
            } catch (e) {
              return { slug: s, error: String(e) };
            }
          }),
        );
        return Response.json(out);
      },
    },
  },
});
