// TEMPORARY (Issue #62): checks that the deployed server can read HelloFresh pages. Removed before review.
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/hf-probe")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const q = new URL(request.url).searchParams;
        const slug = (q.get("slug") ?? "").replace(/[^a-z0-9-]/g, "");
        const r = await fetch(`https://www.hellofresh.com.au/recipes/${slug}`, {
          headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; WannPlanner/1.0)" },
        });
        const html = await r.text();
        const ld = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
        const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? "";
        const found: Record<string, unknown>[] = [];
        const walk = (v: unknown, path: string) => {
          if (!v || typeof v !== "object") return;
          if (!Array.isArray(v)) {
            const o = v as Record<string, unknown>;
            if (Array.isArray(o.steps) && Array.isArray(o.ingredients)) found.push({ path, o });
          }
          for (const [k, c] of Object.entries(v)) walk(c, `${path}.${k}`);
        };
        walk(JSON.parse(next || "{}"), "");
        const shape = (v: unknown, d = 0): unknown =>
          Array.isArray(v) ? [v.length, d < 4 ? shape(v[0], d + 1) : "..."]
          : v && typeof v === "object" ? (d < 4 ? Object.fromEntries(Object.entries(v).map(([k, c]) => [k, shape(c, d + 1)])) : "...")
          : typeof v === "string" ? `s:${v.slice(0, 14)}` : v;
        const ldr = ld.map((t) => { const j = JSON.parse(t); return shape(j); });
        const first = found[0]?.o as Record<string, any> | undefined;
        return Response.json({
          status: r.status, count: found.length, paths: found.map((f) => f.path).slice(0, 5),
          keys: first && Object.keys(first).join(" "),
          step: shape(first?.steps?.[1]), stepIngredientCounts: first?.steps?.map((x: any) => x.ingredients?.length ?? null),
          ingredient: shape(first?.ingredients?.[0]), yields: shape(first?.yields), prepTime: first?.prepTime, totalTime: first?.totalTime,
          ldTypes: ld.map((t) => JSON.parse(t)["@type"]), ld: ldr[1],
        });
      },
    },
  },
});
