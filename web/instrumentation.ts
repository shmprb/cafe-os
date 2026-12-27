import { founderSite, publicAddress } from "./lib/site";

/** Pages and headers carry the address they were built with, so a copy started under another one must not go live. */
export function register() {
  const started = publicAddress() ?? "";
  if (!founderSite() && started !== process.env.CAFE_BUILT_FOR)
    throw new Error(`This build was made for ${process.env.CAFE_BUILT_FOR || "local use"} but CAFE_ORIGIN is ${started || "local"}. Build again with the same CAFE_ORIGIN.`);
}
