# browscript — Architecture

**Role:** This is the source of truth for browscript's runtime design — modules, data flow, lifecycle, and the decisions behind them. For the user-facing DSL / CLI / library reference, see [Specification.md](./Specification.md); for an introduction, see the [README](../README.md).

**Origin:** Extracted from PugPage's declarative test runner, with the dev-server coupling removed and all `Deno.*` APIs replaced by Node-compatible (Deno-also-supported) ones.

## Overview

browscript is a cross-runtime (Node and Deno) CLI and library that turns declarative YAML into browser automation and tests via Playwright. Two facets share one engine:

- **Automation** — run a YAML file of steps against a live URL for side effects (form submission, clicking through a flow, warming state). No data extraction, no output capture, no REPL.
- **Testing** — the same steps plus assertions; fail-fast reporting; exit `0`/`1`.

The engine is **server-agnostic**: it never starts a server. You point it at a URL.

## Scope & non-goals

**In scope:**
- Declarative YAML → Playwright automation + assertions.
- Cross-runtime: Node (`npm install browscript`) and Deno (`npm:browscript`).
- Two entry points: the `browscript` CLI and the `runTests()` library API.
- Human-assist: headed mode + persistent profile (login persistence).

**Non-goals (YAGNI):**
- Data extraction / output action (no scraping to stdout/CSV).
- Interactive REPL or step-by-step driver.
- A `pause` action — `wait` covers human handoffs via the long headed timeout.
- A second browser engine (WebDriver / CDP). Playwright/Chromium only.
- JSR publishing. npm only.
- Assertion libraries beyond the built-in DSL.
- Continue-on-failure / parallel execution. Fail-fast only.

## Modules

| File | Responsibility |
|---|---|
| `src/index.ts` | Public exports: `runTests`, `RunOptions` |
| `src/cli.ts` | Arg parse (`node:util` `parseArgs`), glob test files, exit codes; shebang bin |
| `src/runner.ts` | `runTests()`: browser/context lifecycle + orchestration + reporting |
| `src/tree.ts` | `flattenTestTree` + DSL shape validation (fail-fast) |
| `src/selectors.ts` | `normalizeSelectorTargets` (string \| object \| array → uniform) |
| `src/actions.ts` | `runActionGroup` + action implementations |

`actions.ts`, `tree.ts`, and `selectors.ts` are pure logic with no runtime-specific APIs — they port verbatim from PugPage. `runner.ts` reads files and parses YAML directly (`node:fs/promises` + `js-yaml`); `cli.ts` globs directly (`fast-glob`) — no wrapper modules.

## Data flow

```
CLI args / RunOptions
  → cli.ts globs *.yaml (CLI) or accepts testFiles (library)
  → runTests({ testFiles, baseUrl?, headless?, userDataDir?, verbose? })
    → launch browser or persistent context
    → if baseUrl: page.goto(baseUrl) once (seeds context)
    → per file: read & parse YAML → tree.flattenTestTree
      → per case: actions.runActionGroup per group, in order
        → Playwright drives the page (goto/fill/click/select/wait/has/no/url/status/js)
        → first failure stops the run (fail-fast)
    → close browser/context (always — see Error handling)
  → runner returns boolean; CLI maps to exit code
```

## Browser lifecycle (runner.ts)

- Default: `chromium.launch({ headless })`.
- If `userDataDir` is provided: `chromium.launchPersistentContext(userDataDir, { headless })`, and pages come from `context.newPage()`. Cookies / session / `localStorage` persist across runs — this is the login-persistence mechanism.
- `headless` default differs by surface (see Human-assist).
- If `baseUrl` is provided (library only): a single `page.goto(baseUrl)` runs before any test case, seeding an absolute origin so subsequent relative `goto`s resolve.

The browser binary is installed automatically: a `postinstall` script runs `playwright install chromium`, so `npm install browscript` (and the first `npx browscript` run) fetch Chromium without a manual step.

## Connection model & URL resolution

browscript never starts a server. Connection is by URL only.

**Resolution rule:** relative references resolve against `page.url()` (the browser's current URL), **not** against a configured base.

```ts
// actions.ts goto implementation
const target = new URL(val, page.url()).href;
await page.goto(target, { timeout, waitUntil: "load" });
```

This was verified empirically: Playwright's `page.goto('/subpage')` throws "Cannot navigate to invalid URL" even when the page is already on a real origin — `page.goto()` passes the string straight to the browser's navigate protocol, which requires an absolute URL. Browser-native relative resolution only happens for in-page navigations (link clicks, `window.location`), not the `page.goto` API. So browscript resolves relatives explicitly against `page.url()`.

**Consequences:**
- The first `goto` in a run must be **absolute** (e.g. `goto: http://localhost:3000/login`). The page starts at `about:blank`; a relative `goto` issued there fails fast. (Library mode can seed the origin with `baseUrl` instead.)
- Path-absolute relatives (`/dashboard`) drop the prior query string per RFC 3986.
- No `url:` YAML key, no `--url` CLI flag. The `baseUrl` concept survives only as an optional library parameter that seeds the initial navigation.

The DSL itself — action keys, selector targets, timeout values — is documented in [Specification.md](./Specification.md).

## Timeout semantics

- Default action-group timeout: **5000 ms headless**, **300000 ms (5 min) headed**.
- A per-group `timeout:` overrides the default.
- The mode default is derived from `headless` (CLI: `headless=false` default → headed → 5 min; `--headless` → 5 s. Library: `headless=true` default → 5 s).
- `wait` timing out is a failure (fail-fast). The long headed default is what makes `wait` the human-handoff tool.

## Human-assist

Two opt-in mechanisms (both via flags/options, not new actions):

1. **Headed mode** — the CLI defaults to `headless: false` (browser visible); `--headless` opts into headless for CI. The library defaults to `headless: true`. Headed mode also stretches the default timeout to 5 minutes.
2. **Persistent profile** — `--user-data-dir <dir>` (CLI) / `userDataDir` (library). Uses `chromium.launchPersistentContext(dir, { headless })`; cookies/session/localStorage persist across runs, so a login performed once sticks.

A `pause` action is deliberately **not** provided. The handoff workflow: run headed with `--user-data-dir`, and `wait:` on a selector that appears only after the manual step (login, captcha, OTP). The script blocks up to the 5-minute headed default while the human acts, then continues.

## Error handling & exit codes

- **Invalid DSL** → fail fast with the YAML path and the expected shape (raised in `tree.ts` `flattenTestTree`).
- **Robust cleanup** — `runTests` wraps its body in `try/catch/finally`: any error (invalid DSL or a thrown action) is logged and the function resolves `false` (it does **not** reject), and the browser context is always closed in `finally` — no Chromium leak in library mode. A browser-launch failure (e.g. missing binary) rejects and the CLI surfaces it as exit `1`.
- **First failure stops the run** (fail-fast across files). No continue-on-failure in v1.
- **Library** returns `Promise<boolean>` (`true` = all passed; `false` = at least one failure or invalid DSL).
- **CLI** exits `0` on all-pass; `1` on any failure, invalid DSL, missing files, or no files supplied.

## Cross-runtime design

All dependencies are npm packages that work in both Node and Deno: `playwright`, `js-yaml`, `fast-glob`. The source uses only `node:*` builtins (`node:fs/promises`, `node:util`, `node:path`, `node:http`) and `process.*` — no `Deno.*` APIs anywhere in `src/`. The engine therefore runs as `npm install browscript` (Node) or `npm:browscript` (Deno).

Porting map (PugPage Deno → browscript cross-runtime):

| PugPage (Deno) | browscript |
|---|---|
| `import { parse } from "@std/yaml"` | `import yaml from "js-yaml"` (in `src/runner.ts`) |
| `Deno.readTextFile(p)` | `readFile` from `node:fs/promises` (in `src/runner.ts`) |
| `@std/fs` `expandGlob` | `fast-glob` (`src/cli.ts`) |
| `@std/path` `resolve` | `node:path` (`src/cli.ts`) |
| `Deno.exit(n)` | `process.exit(n)` (`src/cli.ts`) |
| `Deno.stdout.write(...)` | `process.stdout.write(...)` (`src/runner.ts`) |
| `goto` resolves vs `baseUrl` arg | `goto` resolves vs `page.url()` |
| `actions.ts` / `tree.ts` / `selectors.ts` | ported verbatim (pure logic) |

The project is built and tested with Deno 2.9+ itself: `deno check`, `deno test` (`Deno.test` + `jsr:@std/assert`), and `deno bundle` for the npm artifact.

## Project structure

```
browscript/
├── README.md
├── deno.json                # tasks (build/test/check), compilerOptions
├── package.json             # "browscript"; type: module; bin: { browscript: dist/cli.js }; runtime deps
├── docs/
│   ├── Architecture.md      # this file — design source of truth
│   └── Specification.md      # DSL / CLI / library reference
├── src/                     # index, cli, runner, tree, selectors, actions, yaml, fs
├── test/                    # fixtures/, *.test.ts (Deno.test), browscript.test.yaml, server.ts
└── .github/workflows/       # ci.yml (build + test), release.yml (npm publish on tag)
```

## Build & distribution

- **Build:** `deno bundle` (Deno 2.9+) compiles `src/` → `dist/` as **ESM only** (no CJS). The npm packages (`playwright`, `js-yaml`, `fast-glob`) are kept external via `--external`, so they resolve from `node_modules` in Node and via `npm:` in Deno; `--declaration` emits `dist/index.d.ts`; `bin` → `dist/cli.js` (shebang preserved). Build command: `deno task build` (see `deno.json`). (`deno bundle` is experimental in 2.9; it's isolated to the `build` task so it's easy to swap if the command changes.)
- `dist/` is a publish artifact (gitignored), built at publish time via `prepublishOnly: deno task build`.
- Published to npm only (no JSR). Node runs `npx browscript`; Deno runs `deno run -A npm:browscript`.
- Chromium auto-installs via a `postinstall` hook (`playwright install chromium`).
- **Dev toolchain:** Deno only — `deno install`, `deno check`, `deno test`, `deno task build`. No `tsc`/`tsup`/`vitest`; `devDependencies` are type-only (`@types/node`, `@types/js-yaml`).

## Testing strategy

- **Unit** (`Deno.test`): `test/selectors.test.ts`, `test/tree.test.ts`, `test/infra.test.ts` (fs + yaml) — pure-logic tests of the flattener, selector normalizer, and infra wrappers.
- **Contract:** `test/runner.test.ts` — verifies `runTests` resolves `false` (not reject) on invalid DSL.
- **Dogfood:** `test/dogfood.test.ts` runs `test/browscript.test.yaml` against static fixture HTML served by `test/server.ts` — proves the engine end-to-end and doubles as the canonical example.
- **CLI smoke:** `test/smoke-cli.test.ts` spawns the built `dist/cli.js` and asserts exit codes (`0` on pass; `1` on no-files / no-match); auto-skipped when `dist/` isn't built.
- All tests run via `deno test --allow-all`; Playwright launches a real browser under Deno.
- **CI:** `.github/workflows/ci.yml` (Deno ≥ 2.9.0) runs `deno task check` + `build` + `test` on PR and push to `main`. `.github/workflows/release.yml` builds with Deno and publishes to npm on a semver tag.

## Versioning & release

- Plain semver tags (e.g. `0.1.0`). Push a tag (`v0.1.0` or `0.1.0`) to trigger `release.yml`, which builds and runs `npm publish` using the `NPM_TOKEN` secret.
- First release: `0.1.0`.
