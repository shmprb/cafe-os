import { previewPoints } from "../checkout/logic";

export const DEMO_CHECKOUT = {
  amountPaise: 30000,
  ratePerHundred: 10,
  startingPoints: 1200,
  rewardCost: 1000,
  rewardName: "Premium coffee",
  rewardSize: "Regular",
  minSpendPaise: 30000,
} as const;

export type DemoStage =
  "ready" | "requested" | "approved" | "settled" | "declined";
export type DemoAction = "request" | "approve" | "decline" | "settle" | "reset";
export type DemoState = {
  stage: DemoStage;
  available: number;
  pending: number;
  held: number;
};

export function initialDemoState(): DemoState {
  return {
    stage: "ready",
    available: DEMO_CHECKOUT.startingPoints,
    pending: 0,
    held: 0,
  };
}

export function demoTransition(
  state: DemoState,
  action: DemoAction,
): DemoState {
  if (action === "reset") return initialDemoState();
  if (
    (state.stage === "ready" || state.stage === "declined") &&
    action === "request"
  ) {
    return { ...initialDemoState(), stage: "requested" };
  }
  if (state.stage === "requested" && action === "approve") {
    return {
      stage: "approved",
      available: DEMO_CHECKOUT.startingPoints - DEMO_CHECKOUT.rewardCost,
      pending: 0,
      held: DEMO_CHECKOUT.rewardCost,
    };
  }
  if (state.stage === "requested" && action === "decline") {
    return { ...initialDemoState(), stage: "declined" };
  }
  if (state.stage === "approved" && action === "settle") {
    return {
      stage: "settled",
      available: DEMO_CHECKOUT.startingPoints - DEMO_CHECKOUT.rewardCost,
      pending: previewPoints(
        DEMO_CHECKOUT.amountPaise,
        DEMO_CHECKOUT.ratePerHundred,
      ),
      held: 0,
    };
  }
  return state;
}

const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const gstinError =
  "Enter GSTIN in the 15-character format or leave it blank. Format checking does not verify it with GST records.";

export function checkGstinFormat(
  value: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const clean = value.trim().toUpperCase();
  if (!clean) return { ok: true, value: null };
  if (clean.length !== 15 || !gstinPattern.test(clean))
    return { ok: false, error: gstinError };
  return { ok: true, value: clean };
}

export function formatPaise(paise: number): string {
  if (!Number.isFinite(paise) || !Number.isInteger(paise) || paise < 0)
    return "—";
  const whole = Math.floor(paise / 100);
  const fraction = paise % 100;
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(whole);
  return `₹${formatted}${fraction ? "." + String(fraction).padStart(2, "0") : ""}`;
}

export function formatPoints(points: number): string {
  if (!Number.isFinite(points) || !Number.isInteger(points) || points < 0)
    return "—";
  return new Intl.NumberFormat("en-IN").format(points);
}

export function formatIstDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

export type LandingPlan = {
  code: "single-outlet" | "multi-outlet";
  name: string;
  tagline: string;
  monthlyPaise: number;
  outletLimit: number;
  features: string[];
};

// Plainly illustrative packaging. The database seeds the same authoritative plans;
// this build does not take payment or enforce plan limits.
export const LANDING_PLANS: LandingPlan[] = [
  {
    code: "single-outlet",
    name: "Single outlet",
    tagline: "For one café counter and its regulars.",
    monthlyPaise: 99900,
    outletLimit: 1,
    features: [
      "One outlet with loyalty checkout",
      "Customer reward approvals and history",
      "Menu and table QR ordering",
      "Two-step owner sign-in and staff roles",
    ],
  },
  {
    code: "multi-outlet",
    name: "Multi-outlet",
    tagline: "For a small group running more than one counter.",
    monthlyPaise: 199900,
    outletLimit: 3,
    features: [
      "Everything in Single outlet",
      "Shared points across up to three outlets",
      "Outlet-specific staff assignments",
      "Menu, tables and recovery across outlets",
    ],
  },
];
