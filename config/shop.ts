export const CATEGORIES = ["tech", "tools", "food", "merch", "toys"] as const;
export type Category = (typeof CATEGORIES)[number];

export const LOW_STOCK = 5;
/** Different items in one order. Keeps the QR code small enough to scan off a laptop. */
export const CART_MAX_LINES = 8;
/** Of one item, when neither stock nor the per-hacker limit is lower. */
export const CART_MAX_QTY = 10;
export const ORDER_TTL_MINUTES = 30;

type Look = { re: RegExp; category: Category; photo?: string };

// Cutouts from the Figma file, matched on the item's name.
const LOOKS: Look[] = [
  { re: /headphone|earbud/i, category: "tech", photo: "/shop/headphones.webp" },
  {
    re: /charg|cable|power|battery/i,
    category: "tech",
    photo: "/shop/charger.webp",
  },
  {
    re: /screw|tool|wrench|plier/i,
    category: "tools",
    photo: "/shop/screwdrivers.webp",
  },
  {
    re: /candy|sour|snack|chocolate|kids|chips|drink/i,
    category: "food",
    photo: "/shop/sour-patch-kids.webp",
  },
  {
    re: /\bled\b|light|lamp/i,
    category: "tech",
    photo: "/shop/led-strips.webp",
  },
  {
    re: /micro|arduino|\bpi\b|pico|board|chip/i,
    category: "tech",
    photo: "/shop/microcontroller.webp",
  },
  {
    re: /tamagotchi|game|toy|plush/i,
    category: "toys",
    photo: "/shop/tamagotchi.webp",
  },
  { re: /shirt|hoodie|sock|\bhat\b|sticker|tote/i, category: "merch" },
];

/** Shelf and photo guessed from the name, until an organizer sets the shelf. */
export function lookFor(name: string): { category: Category; photo?: string } {
  return LOOKS.find((l) => l.re.test(name)) ?? { category: "merch" };
}
