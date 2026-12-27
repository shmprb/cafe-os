import { config } from "zod";

// The site's own security rules refuse code made from text, so the library must not try it first.
config({ jitless: true });

export { z } from "zod";
