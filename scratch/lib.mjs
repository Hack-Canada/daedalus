// THROWAWAY Playwright helpers for writeup screenshots.
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";

export const BASE = "http://localhost:3001";
export const OUT = "/Users/jamescow/Documents/Daedalus/writeup-screenshots";
export const STATE_DIR = new URL("./state/", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(STATE_DIR, { recursive: true });

const HIDE_CSS = `
  nextjs-portal, [data-nextjs-toast], [data-next-badge-root], #__next-build-watcher { display: none !important; }
  label:has(> select[aria-label="Preview hackathon phase"]) { display: none !important; }
`;

export function sql(text) {
  return execSync(`docker exec -i daedalus-shots psql -U postgres -v ON_ERROR_STOP=1 -q`, { input: text }).toString();
}

export async function launch() {
  return chromium.launch({
    executablePath:
      process.env.HOME +
      "/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell",
  });
}

export async function context(browser, { user, phase, width = 1440, height = 900, mobile = false } = {}) {
  const opts = {
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: "light",
    isMobile: mobile,
    hasTouch: mobile,
  };
  if (user && fs.existsSync(STATE_DIR + user + ".json")) opts.storageState = STATE_DIR + user + ".json";
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((css) => {
    const add = () => {
      const s = document.createElement("style");
      s.textContent = css;
      document.documentElement.appendChild(s);
    };
    if (document.documentElement) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_CSS);
  if (phase) await setPhase(ctx, phase);
  return ctx;
}

export async function setPhase(ctx, phase) {
  await ctx.addCookies([{ name: "hc-phase", value: phase, url: BASE }]);
}

export async function login(browser, key, email, password = "hackcanada-demo") {
  const ctx = await context(browser);
  const page = await ctx.newPage();
  await page.goto(BASE + "/sign-in", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 60000 });
  await ctx.storageState({ path: STATE_DIR + key + ".json" });
  await ctx.close();
}

export async function settle(page, ms = 1500) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

export async function shot(page, name, { full = "auto" } = {}) {
  const path = `${OUT}/${name}.png`;
  await page.screenshot({ path });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = page.viewportSize().height;
  let fullPath = null;
  if (full === true || (full === "auto" && h > vh * 1.25)) {
    fullPath = `${OUT}/${name}-full.png`;
    await page.screenshot({ path: fullPath, fullPage: true });
  }
  console.log(name, "scrollHeight", h, fullPath ? "(+full)" : "");
  return { path, fullPath, h };
}
