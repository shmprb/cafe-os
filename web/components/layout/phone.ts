import "server-only";
import { headers } from "next/headers";
import { userAgent } from "next/server";

/**
 * Whether this request comes from a phone, so a shell can put its phone bar in the first HTML instead of
 * pushing the page down later. Only a first answer: once scripts run, the width of the window decides.
 */
export async function onPhone() {
  const request = await headers();
  const told = request.get("sec-ch-ua-mobile");
  return told ? told === "?1" : userAgent({ headers: request }).device.type === "mobile";
}
