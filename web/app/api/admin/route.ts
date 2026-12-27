import { createClient } from "@/lib/supabase/server";
import { whoIs } from "@/lib/supabase/who";
import { adminOperation } from "@/lib/validation/admin";
import { readJson } from "@/lib/request";
import { founderSite } from "@/lib/site";

const refused = { ORIGIN_REFUSED: "Request refused.", REQUEST_TOO_LARGE: "Request too large.", INVALID_REQUEST: "Check the required fields." };

function reply(payload: unknown, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!founderSite()) return reply({ error: "Not found" }, 404);
  const sent = await readJson(request, 8192);
  if (!("body" in sent)) return reply({ error: refused[sent.code], code: sent.code }, sent.status);
  const input = adminOperation(sent.body);
  if (!input) return reply({ error: "Check the required fields.", code: "INVALID_REQUEST" }, 400);
  const db = await createClient();
  const who = await whoIs(db);
  if (who === "unreachable") return reply({ error: "Unable to load the requested records.", code: "UNAVAILABLE" }, 503);
  if (!who) return reply({ error: "Sign in again.", code: "SESSION_ENDED" }, 401);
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
