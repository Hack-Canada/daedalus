import { useCallback, useMemo, useSyncExternalStore } from "react";

import { CART_MAX_LINES, CART_MAX_QTY } from "@/config/shop";

type Cart = Record<string, number>;

const CHANGED = "beaver-cart";
const keyFor = (userId: string) => `beaver-cart:${userId}`;

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
}

function parse(raw: string): Cart {
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object") return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, n]) => Number.isInteger(n) && (n as number) > 0,
      ),
    ) as Cart;
  } catch {
    return {};
  }
}

/**
 * The store cart. It lives in this browser because nothing is reserved until an
 * organizer scans the order.
 */
export function useCart(userId: string) {
  const key = keyFor(userId);
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) ?? "{}",
    () => "{}",
  );
  const cart = useMemo(() => parse(raw), [raw]);
  const count = Object.values(cart).reduce((n, q) => n + q, 0);
  const full = Object.keys(cart).length >= CART_MAX_LINES;

  const setQty = useCallback(
    (itemId: string, qty: number) => {
      const next = parse(localStorage.getItem(key) ?? "{}");
      if (qty > 0) next[itemId] = Math.min(qty, CART_MAX_QTY);
      else delete next[itemId];
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );

  const clear = useCallback(() => {
    localStorage.removeItem(key);
    window.dispatchEvent(new Event(CHANGED));
  }, [key]);

  return { cart, count, full, setQty, clear };
}
