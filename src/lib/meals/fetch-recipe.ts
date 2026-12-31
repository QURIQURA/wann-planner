import { isHelloFreshUrl, parseRecipeHtml, type ParsedRecipe } from "./recipe";

const MAX_CHARS = 8_000_000;

/** Server only (the browser may not read hellofresh.com.au directly). Errors are shown to the user. */
export async function fetchHelloFreshRecipe(url: string): Promise<ParsedRecipe> {
  if (!isHelloFreshUrl(url)) throw new Error("HelloFresh 링크만 읽을 수 있어요.");
  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        accept: "text/html",
        "accept-language": "en-AU,en;q=0.9",
        "user-agent": "Mozilla/5.0 (compatible; WannPlanner/1.0)",
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error(
      "HelloFresh 페이지에 연결하지 못했어요. 잠시 뒤 다시 하거나 레시피 글을 붙여 넣어 주세요.",
    );
  }
  if (res.url && !isHelloFreshUrl(res.url))
    throw new Error("이 링크는 HelloFresh 밖으로 이동해요.");
  if (!res.ok)
    throw new Error(
      `HelloFresh 페이지를 열지 못했어요 (${res.status}). 레시피 글을 붙여 넣어 주세요.`,
    );
  const html = await res.text();
  const recipe = html.length <= MAX_CHARS ? parseRecipeHtml(html) : null;
  if (!recipe)
    throw new Error(
      "이 페이지에서 레시피를 찾지 못했어요. 메뉴 하나의 링크인지 확인하거나 레시피 글을 붙여 넣어 주세요.",
    );
  return recipe;
}
