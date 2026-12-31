import { siteAddress } from "./site";

type Refusal = { status: 400 | 403 | 413; code: "INVALID_REQUEST" | "ORIGIN_REFUSED" | "REQUEST_TOO_LARGE" };

/**
 * Reads JSON posted by this site's own pages; every data route starts here.
 * Another site cannot forge the origin. The size is counted as the body is read,
 * because a sender can leave the declared length out. next.config.ts limits what is held before that.
 */
export async function readJson(request: Request, limit: number): Promise<{ body: unknown; size: number } | Refusal> {
  const invalid = { status: 400, code: "INVALID_REQUEST" } as const;
  const large = { status: 413, code: "REQUEST_TOO_LARGE" } as const;
  const expected = siteAddress() ?? new URL(request.url).protocol + "//" + request.headers.get("host");
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (request.headers.get("origin") !== expected || type !== "application/json") return { status: 403, code: "ORIGIN_REFUSED" };
  if (Number(request.headers.get("content-length")) > limit) return large;
  if (!request.body) return invalid;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "", size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { body: JSON.parse(text + decoder.decode()), size };
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return large;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return invalid;
  }
}
