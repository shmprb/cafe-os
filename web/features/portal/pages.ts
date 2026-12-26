/** The customer's pages. The tab title and the navigation both read from here, so a page cannot be called two things. */
export const pages = {
  home: { title: "Home", path: "/my" },
  rewards: { title: "Rewards", path: "/my/rewards" },
  history: { title: "History", path: "/my/history" },
  account: { title: "Account", path: "/my/account" },
  link: { title: "Link your account", path: "/my/link" },
} as const;
export type PortalView = keyof typeof pages;
export type Restaurant = { id: string; name: string };

export function pathTo(view: PortalView, restaurant?: string | null) {
  const { path } = pages[view];
  return restaurant ? `${path}?c=${encodeURIComponent(restaurant)}` : path;
}

/** The restaurant an address asks for, or the first linked one when it asks for none or for one that is not linked. */
export function restaurantFor(links: Restaurant[], asked?: string | null): Restaurant | undefined {
  return links.find((link) => link.id === asked) ?? links[0];
}
