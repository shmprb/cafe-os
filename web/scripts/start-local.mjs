import { manageLocal } from "./private.mjs";
const action = process.argv[2];
try {
  const s = await manageLocal(action);
  if (s) console.log("Private ports verified", s.project, s.api, s.mail);
  if (action === "check") console.log("Database updates verified");
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}
