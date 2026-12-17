const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const localDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export const money = (paise: number) => rupees.format(paise / 100);
export const dateTime = (date: string) => localDate.format(new Date(date));

export function dateIST(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export const todayIST = () => dateIST(new Date());

export function phoneNumber(value: string) {
  const digits = value.trim().replace(/[\s()-]/g, "");
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
  return match ? `+91${match[1]}` : null;
}

export function paidPaise(value: string) {
  if (!/^\d{1,9}(?:\.\d{0,2})?$/.test(value.trim())) return null;
  const [rupees, fraction = ""] = value.trim().split(".");
  const amount = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return amount >= 1 && amount <= 100000000 ? amount : null;
}

export function message(error: unknown) {
  if (error instanceof Error) {
    if (error.message === "MFA_REQUIRED") return "Verify your two-step sign-in to continue.";
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export function interrupted(error: unknown) {
  return error instanceof Error && error.message.startsWith("Connection interrupted.");
}

export const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
