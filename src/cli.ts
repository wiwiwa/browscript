#!/usr/bin/env node
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import fg from "fast-glob";
import { runTests } from "./runner.ts";

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    options: {
      headless: { type: "boolean", default: false },
      "user-data-dir": { type: "string" },
      verbose: { type: "boolean", short: "v", default: false },
    },
    allowPositionals: true,
  });

  if (positionals.length === 0) {
    console.error("Usage: browscript [--headless] [--user-data-dir <dir>] [-v|--verbose] <files...>");
    process.exit(1);
  }

  const expanded = new Set<string>();
  for (const pattern of positionals) {
    for (const match of await fg(pattern, { onlyFiles: true })) expanded.add(match);
  }
  const testFiles = [...expanded].sort();

  if (testFiles.length === 0) {
    console.error(`browscript: no files matched: ${positionals.join(" ")}`);
    process.exit(1);
  }

  const ok = await runTests({
    testFiles: testFiles.map((f) => resolve(f)),
    headless: values.headless,
    userDataDir: values["user-data-dir"],
    verbose: values.verbose,
  });

  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
