import { createClient } from "@/lib/supabase/server";
import { readJson } from "@/lib/request";
import { parseEnquiryInput } from "@/lib/validation/operations";

const headers = { "Cache-Control": "no-store" };
const reject = (status: number) => Response.json({ error: "Unable to save this request." }, { status, headers });

export async function POST(request: Request) {
  const input = await readJson(request, 12_000);
  if (!("body" in input)) return reject(input.status);
  const parsed = parseEnquiryInput(input.body);
  if (!parsed.ok) return reject(400);
  const { name, email, phone, cafe_name, message, topic } = parsed.value;
  const db = await createClient();
  const { error } = await db.rpc("cafe_submit_enquiry", { p_name: name, p_email: email, p_phone: phone, p_cafe_name: cafe_name, p_message: message, p_topic: topic });
  if (error) return reject(error.message === "RATE_LIMITED" ? 429 : 503);
  return Response.json({ ok: true }, { headers });
}
