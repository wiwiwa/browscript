import { assertEquals } from "jsr:@std/assert";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startFixtureServer } from "./server.ts";

const CLI = join(Deno.cwd(), "dist", "cli.js");
const cliExists = existsSync(CLI);

async function runCli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const child = new Deno.Command("node", {
    args: [CLI, ...args],
    stdout: "piped",
    stderr: "piped",
  }).spawn();
  const [stdout, stderr, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.status,
  ]);
  return { code: status.code, stdout, stderr };
}

Deno.test({
  name: "cli: exits 0 on a passing run with an absolute first goto",
  ignore: !cliExists,
  fn: async () => {
    const server = await startFixtureServer();
    const dir = join(tmpdir(), `browscript-smoke-${Date.now()}`);
    await mkdir(dir, { recursive: true });
    const smokeYaml = join(dir, "smoke.yaml");
    await writeFile(
      smokeYaml,
      `smoke:\n  - goto: ${server.url}/\n    has:\n      h1: Welcome\n`,
    );
    try {
      const res = await runCli(["--headless", smokeYaml]);
      assertEquals(res.code, 0);
    } finally {
      await server.close();
    }
  },
});

Deno.test({
  name: "cli: exits 1 when no files are supplied",
  ignore: !cliExists,
  fn: async () => {
    const res = await runCli(["--headless"]);
    assertEquals(res.code, 1);
  },
});

Deno.test({
  name: "cli: exits 1 when the glob matches nothing",
  ignore: !cliExists,
  fn: async () => {
    const res = await runCli(["--headless", "test/definitely-nope-*.yaml"]);
    assertEquals(res.code, 1);
  },
});
