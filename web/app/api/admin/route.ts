import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminOperation } from "@/lib/validation/admin";
import { founderSite } from "@/lib/site";

function reply(payload: unknown, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readBody(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body = "",
    bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    bytes += value.byteLength;
    if (bytes > 8192) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

export async function POST(request: NextRequest) {
  if (!founderSite()) return reply({ error: "Not found" }, 404);
  const origin = request.headers.get("origin");
  const expected = process.env.CAFE_ORIGIN || `${request.nextUrl.protocol}//${request.headers.get("host")}`;
  if (
    !origin ||
    origin !== expected ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    return reply({ error: "Request refused.", code: "ORIGIN_REFUSED" }, 403);
  if (Number(request.headers.get("content-length")) > 8192)
    return reply({ error: "Request too large.", code: "REQUEST_TOO_LARGE" }, 413);
  const raw = await readBody(request).catch(() => "");
  if (raw === null) return reply({ error: "Request too large.", code: "REQUEST_TOO_LARGE" }, 413);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return reply({ error: "Check the required fields.", code: "INVALID_REQUEST" }, 400);
  }
  const input = adminOperation(json);
  if (!input) return reply({ error: "Check the required fields.", code: "INVALID_REQUEST" }, 400);
  const db = await createClient();
  const { data: session } = await db.auth.getClaims();
  if (!session?.claims) return reply({ error: "Sign in again.", code: "SESSION_ENDED" }, 401);
  const { data, error } = await db.rpc(input.op, input.params);
  if (error) {
    if (error.message === "MFA_REQUIRED")
      return reply({ error: "Verify your authenticator.", code: "MFA_REQUIRED" }, 403);
    if (error.code === "42501") return reply({ error: "Admin access is required.", code: "ACCESS_DENIED" }, 403);
    if (error.code === "22023")
      return reply({ error: "Check the directory filters.", code: "INVALID_REQUEST" }, 400);
    console.error("Admin operation failed", input.op, error.code);
    return reply({ error: "Unable to load the requested records.", code: "UNAVAILABLE" }, 503);
  }
  if (input.op === "cafe_admin_business_detail" && !data)
    return reply({ error: "Business not found.", code: "NOT_FOUND" }, 404);
  return reply({ data });
}
