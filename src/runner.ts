import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
// @ts-types="npm:@types/js-yaml@^4.0.9"
import yaml from "js-yaml";
import { readFile } from "node:fs/promises";
import { flattenTestTree, type TestCase } from "./tree.ts";
import { runActionGroup } from "./actions.ts";

export interface RunOptions {
  /** Required: paths to .yaml files. */
  testFiles: string[];
  /** Optional: if set, page.goto(baseUrl) once before tests, seeding an absolute origin. */
  baseUrl?: string;
  /** Default true (automated). The CLI overrides to false. */
  headless?: boolean;
  /** Optional: persistent profile directory → login persistence across runs. */
  userDataDir?: string;
  /** Optional: stream browser console/warnings/errors to stdout. */
  verbose?: boolean;
}

function defaultTimeoutFor(headless: boolean): number {
  return headless ? 5000 : 300000;
}

async function runTestCase(page: Page, testCase: TestCase, defaultTimeout: number): Promise<string | null> {
  for (let i = 0; i < testCase.groups.length; i++) {
    const failure = await runActionGroup(
      page,
      `${testCase.name} [${i + 1}]`,
      testCase.groups[i],
      defaultTimeout,
    );
    if (failure) return failure;
  }
  return null;
}

export async function runTests(opts: RunOptions): Promise<boolean> {
  const headless = opts.headless ?? true;
  const defaultTimeout = defaultTimeoutFor(headless);

  let context: Browser | BrowserContext;
  if (opts.userDataDir) {
    context = await chromium.launchPersistentContext(opts.userDataDir, { headless });
  } else {
    context = await chromium.launch({ headless });
  }

  try {
    const page = await context.newPage();

    if (opts.verbose) {
      page.on("console", (msg) => {
        const type = msg.type();
        if (type === "log") {
          console.log(`\n[BROWSER CONSOLE LOG] ${msg.text()}`);
        } else if (type === "warning") {
          console.log(`\n[BROWSER CONSOLE WARN] ${msg.text()}`);
        } else if (type === "error") {
          console.log(`\n[BROWSER CONSOLE ERROR] ${msg.text()}`);
        }
      });
      page.on("pageerror", (err) => {
        console.log(`\n[BROWSER CONSOLE ERROR] ${err.message}`);
      });
    }

    if (opts.baseUrl) {
      await page.goto(opts.baseUrl, { waitUntil: "load" });
    }

    let allPassed = true;

    for (const testFile of opts.testFiles) {
      console.log(`\nRunning tests in ${testFile.split("/").pop()}...`);
      const parsed = yaml.load(await readFile(testFile, "utf8"));
      const testCases = flattenTestTree(parsed);

      for (const testCase of testCases) {
        process.stdout.write(`  ${testCase.name} ... `);
        const failure = await runTestCase(page, testCase, defaultTimeout);
        if (failure) {
          console.log("\x1b[31mFAILED\x1b[0m");
          console.log(`    ${testFile}: ${failure}`);
          allPassed = false;
          break;
        } else {
          console.log("\x1b[32mok\x1b[0m");
        }
      }
      if (!allPassed) break;
    }

    return allPassed;
  } catch (e) {
    console.error(`browscript: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  } finally {
    await context.close();
  }
}
