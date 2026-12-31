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
        const at = next.indexOf(q.get("find") ?? '"steps"');
        return Response.json({ status: r.status, length: html.length, ld, nextLength: next.length, next: next.slice(Math.max(0, at - 300), at + 3000) });
      },
    },
  },
});
