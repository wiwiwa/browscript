import { assertEquals } from "jsr:@std/assert";
import { join } from "node:path";
import { runTests } from "../src/index.ts";
import { startFixtureServer } from "./server.ts";

Deno.test("dogfood: browscript runs itself against fixtures (engine end-to-end)", async () => {
  const server = await startFixtureServer();
  try {
    const ok = await runTests({
      testFiles: [join(Deno.cwd(), "test", "browscript.test.yaml")],
      baseUrl: server.url,
      headless: true,
    });
    assertEquals(ok, true);
  } finally {
    await server.close();
  }
});
