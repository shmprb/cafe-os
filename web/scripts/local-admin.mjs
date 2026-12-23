import { createClient } from "@supabase/supabase-js";
import { checkLocal } from "./private.mjs";

export function localAdmin(stack = checkLocal()) {
  return createClient(stack.api, stack.admin, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
