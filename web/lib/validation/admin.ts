import { z } from "./zod";
import { limit } from "./typed";

const id = z.uuid();
const state = z.enum(["all", "active", "inactive"]);
const review = z.enum(["all", "unsubmitted", "pending", "reviewed", "needs_changes"]);
const date = z.iso.datetime({ offset: true });
const period = z.union([z.literal(7), z.literal(30), z.literal(90)]);
export function overviewDays(value: unknown): 7 | 30 | 90 {
  return value === "7" ? 7 : value === "90" ? 90 : 30;
}

const directory = z
  .strictObject({
    p_search: z.string().trim().max(100).default(""),
    p_state: state.default("all"),
    p_review: review.default("all"),
    p_before_at: date.nullable().default(null),
    p_before_id: id.nullable().default(null),
    p_limit: z.number().int().min(1).max(50).default(25),
  })
  .refine((input) => (input.p_before_at === null) === (input.p_before_id === null));

const operations = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("cafe_admin_access"), params: z.strictObject({}) }),
  z.strictObject({ op: z.literal("cafe_admin_overview"), params: z.strictObject({ p_days: period.default(30) }) }),
  z.strictObject({ op: z.literal("cafe_admin_business_list"), params: directory }),
  z.strictObject({ op: z.literal("cafe_admin_business_detail"), params: z.strictObject({ p_business: id }) }),
]);

export function adminOperation(input: unknown) {
  const parsed = operations.safeParse(input);
  return parsed.success ? parsed.data : null;
}

export type DirectoryFilters = z.infer<typeof directory>;
export const businessId = (value: unknown) => id.safeParse(value).success;

export function directoryFilters(query: Record<string, string | string[] | undefined>): DirectoryFilters {
  const parsed = directory.safeParse({
    p_search: typeof query.q === "string" ? query.q : "",
    p_state: state.safeParse(query.state).data ?? "all",
    p_review: review.safeParse(query.review).data ?? "all",
    p_before_at: typeof query.before === "string" ? query.before : null,
    p_before_id: typeof query.cursor === "string" ? query.cursor : null,
    p_limit: 25,
  });
  if (parsed.success) return parsed.data;
  // A malformed/stale cursor must not become an unbounded directory request.
  return directory.parse({
    p_search: typeof query.q === "string" ? limit(query.q.trim(), 100) : "",
    p_state: state.safeParse(query.state).data ?? "all",
    p_review: review.safeParse(query.review).data ?? "all",
  });
}

export function directoryHref(filters: DirectoryFilters, cursor?: { at: string; id: string }) {
  const params = new URLSearchParams();
  if (filters.p_search) params.set("q", filters.p_search);
  if (filters.p_state !== "all") params.set("state", filters.p_state);
  if (filters.p_review !== "all") params.set("review", filters.p_review);
  if (cursor) {
    params.set("before", cursor.at);
    params.set("cursor", cursor.id);
  }
  return "/admin/businesses" + (params.size ? `?${params}` : "");
}
