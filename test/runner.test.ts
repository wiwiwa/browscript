import { assertEquals } from "jsr:@std/assert";
import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTests } from "../src/index.ts";

Deno.test("runTests resolves false (not reject) on invalid DSL", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bs-contract-"));
  const file = join(dir, "bad.yaml");
  await writeFile(file, "oops: 42\n");
  const result = await runTests({ testFiles: [file], headless: true });
  assertEquals(result, false);
});
