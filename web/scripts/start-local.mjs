import { manageLocal } from "./private.mjs";
const s = await manageLocal(process.argv[2]);
if (s) console.log("Private ports verified", s.project, s.api, s.mail);
