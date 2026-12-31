import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { fetchHelloFreshRecipe } from "./fetch-recipe";

/** Reads a HelloFresh recipe page on the server, for signed-in users only (Issue #62). */
export const importRecipe = createServerFn({ method: "POST" })
  .inputValidator((data: { url: string }) => {
    if (typeof data?.url !== "string" || data.url.length > 500)
      throw new Error("링크를 확인해 주세요.");
    return { url: data.url };
  })
  .handler(async ({ data }) => {
    // The build-time values are used because Cloudflare previews have no runtime Supabase variables.
    const authorization = getRequest()?.headers.get("authorization") ?? "";
    const me = authorization.startsWith("Bearer ")
      ? await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/user`, {
          headers: { authorization, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        })
      : null;
    if (!me?.ok) throw new Error("다시 로그인해 주세요.");
    return fetchHelloFreshRecipe(data.url);
  });
