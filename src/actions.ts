import type { Page, Response } from "playwright";
import { normalizeSelectorTargets, type SelectorTarget } from "./selectors.ts";

export async function runActionGroup(
  page: Page,
  label: string,
  group: Record<string, unknown>,
  defaultTimeout: number,
): Promise<string | null> {
  const timeout = (group.timeout as number) ?? defaultTimeout;
  let response: Response | null = null;

  const actionFns: Record<string, (val: unknown) => Promise<string | null>> = {
    async goto(val) {
      const targetUrl = new URL(val as string, page.url()).href;
      response = await page.goto(targetUrl, { timeout, waitUntil: "load" });
      return null;
    },
    async status(val) {
      if (response?.status() !== (val as number)) {
        return `${label}: expected status ${val}, got ${response?.status()}`;
      }
      return null;
    },
    async fill(val) {
      for (const [selector, value] of Object.entries(val as Record<string, string>)) {
        await page.locator(selector).fill(value, { timeout });
      }
      return null;
    },
    async select(val) {
      for (const [selector, value] of Object.entries(val as Record<string, string | string[]>)) {
        await page.locator(selector).selectOption(value, { timeout });
      }
      return null;
    },
    async click(val) {
      for (const [sel, texts] of normalizeSelectorTargets(val as SelectorTarget)) {
        if (texts) {
          for (const t of Array.isArray(texts) ? texts : [texts]) {
            await page.locator(sel).filter({ hasText: t }).first().click({ timeout });
          }
        } else {
          await page.locator(sel).first().click({ timeout });
        }
      }
      return null;
    },
    async wait(val) {
      for (const [sel, texts] of normalizeSelectorTargets(val as SelectorTarget)) {
        try {
          if (texts) {
            for (const t of Array.isArray(texts) ? texts : [texts]) {
              await page.locator(sel).filter({ hasText: t }).first().waitFor({ state: "visible", timeout });
            }
          } else {
            await page.locator(sel).first().waitFor({ state: "visible", timeout });
          }
        } catch {
          return `${label}: wait for "${sel}" timed out`;
        }
      }
      return null;
    },
    async url(val) {
      const expected = new URL(val as string, page.url()).pathname;
      try {
        await page.waitForURL(
          (url) => url.pathname === expected || url.pathname === expected.replace(/\/$/, ""),
          { timeout },
        );
      } catch {
        const actual = new URL(page.url()).pathname;
        return `${label}: expected url ${expected}, got ${actual} (timed out)`;
      }
      return null;
    },
    async has(val) {
      for (const [sel, texts] of normalizeSelectorTargets(val as SelectorTarget)) {
        try {
          if (texts) {
            for (const t of Array.isArray(texts) ? texts : [texts]) {
              await page.locator(sel).filter({ hasText: t }).first().waitFor({ state: "attached", timeout });
            }
          } else {
            await page.locator(sel).first().waitFor({ state: "attached", timeout });
          }
        } catch {
          if (texts) {
            const expected = Array.isArray(texts) ? texts : [texts];
            return `${label}: expected "${sel}" with text ${expected.map((t) => `"${t}"`).join(" or ")} to exist`;
          }
          return `${label}: expected "${sel}" to exist`;
        }
      }
      return null;
    },
    async no(val) {
      for (const [sel, texts] of normalizeSelectorTargets(val as SelectorTarget)) {
        if (texts) {
          for (const t of Array.isArray(texts) ? texts : [texts]) {
            const count = await page.locator(sel).filter({ hasText: t }).count();
            if (count > 0) return `${label}: expected "${sel}" with text "${t}" not to exist, found ${count}`;
          }
        } else {
          const count = await page.locator(sel).count();
          if (count > 0) return `${label}: expected "${sel}" not to exist, found ${count}`;
        }
      }
      return null;
    },
    async js(val) {
      const injected = await page.evaluate(() => "jQuery" in window);
      if (!injected) {
        await page.addScriptTag({ url: "https://cdn.jsdelivr.net/npm/jquery@3/dist/jquery.min.js" });
      }
      const script = val as string;
      const expression = script.includes("\n") ? `(async () => { ${script} })()` : script;
      const result = await page.evaluate(expression);
      if (result !== undefined)
        console.log(`\n  [js] ${script} = ${JSON.stringify(result)}`);
      return null;
    },
  };

  for (const [key, val] of Object.entries(group)) {
    if (key === "timeout") continue;
    const fn = actionFns[key];
    if (!fn) continue;
    const failure = await fn(val);
    if (failure) return failure;
  }

  return null;
}
