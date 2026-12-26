import { localAdmin } from "./local-admin.mjs";
const [mode, email] = process.argv.slice(2);
if (!["grant", "revoke"].includes(mode) || !email)
  throw Error("Use grant or revoke followed by a confirmed local test email.");
const { error } = await localAdmin().rpc("cafe_operator_manage_founder", {
  account_email: email,
  enabled: mode === "grant",
});
if (error)
  throw Error(
    "Check that the test account has verified its email and the commerce migration is installed.",
  );
console.log("Founder access " + (mode === "grant" ? "granted." : "revoked."));
