/** The food pictures are used only for what they show: a hot cup of coffee and scoops of ice cream. */
export function foodPicture(item: string) {
  const name = item.toLowerCase();
  if (/\b(coffee|cappuccino|latte|espresso|americano|macchiato|cortado|mocha|flat white)$/.test(name) && !/\b(cold|iced|ice|matcha|chai)\b/.test(name)) return "coffee";
  return /\b(ice cream|gelato|sundae)$/.test(name) ? "dessert" : "";
}
