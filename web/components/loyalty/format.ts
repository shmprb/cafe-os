export { paidPaise, phoneNumber } from "../../lib/validation/typed";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  trailingZeroDisplay: "stripIfInteger",
});

const localDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export const money = (paise: number) => rupees.format(paise / 100);
export const pointsText = (value: number) => `${value.toLocaleString("en-IN")} ${value === 1 ? "point" : "points"}`;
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

export function message(error: unknown) {
  return error instanceof Error ? error.message : "That did not work. Check the connection and try again.";
}
