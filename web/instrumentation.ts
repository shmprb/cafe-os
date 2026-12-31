import { publicAddress } from "./lib/site";

/** Pages and headers carry the address they were built with, so a copy started under another one must not go live. */
export function register() {
  const started = publicAddress() ?? "";
  if (started !== process.env.CAFE_BUILT_FOR)
    throw new Error(`This build was made for ${process.env.CAFE_BUILT_FOR || "local use"} but CAFE_ORIGIN is ${started || "local"}. Build again with the same CAFE_ORIGIN.`);
  if (started && (process.env.CAFE_SITE || "team") !== process.env.CAFE_BUILT_SITE)
    throw new Error("CAFE_SITE must match the site role used when building.");
}
