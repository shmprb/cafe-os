import type { Page } from "@playwright/test";

/**
 * From now on the server gets and saves `operation`, but the browser never hears back, the given number of times.
 * The returned list grows with what each try sent.
 */
export async function loseReplies(page: Page, operation: string, times: number, counts: (params: Record<string, unknown>) => boolean = () => true) {
  const sent: string[] = [];
  await page.route("**/api/cafe", async (route) => {
    const body = route.request().postDataJSON() as { op: string; params: Record<string, unknown> };
    if (body.op !== operation || !counts(body.params)) return route.fallback();
    sent.push(JSON.stringify(body.params));
    if (sent.length > times) return route.fallback();
    await route.fetch();
    return route.abort("connectionreset");
  });
  return sent;
}
