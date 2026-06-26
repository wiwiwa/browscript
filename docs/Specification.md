# browscript — Specification

This is the complete reference for browscript's YAML DSL, CLI, and library API. For a friendlier getting-started overview, see the [README](../README.md).

## Overview

`browscript` is a cross-runtime (Node and Deno) tool that turns declarative YAML into browser automation and tests via Playwright. A single YAML file can drive a real browser through a flow.

Two facets share one engine:

- **Automation** — run steps against a live URL for side effects (submit a form, click through a flow, warm up state). No data extraction, no output capture.
- **Testing** — the same steps plus assertions, with fail-fast reporting and an exit code of `0` (all passed) or `1` (any failure).

`browscript` **never starts a server**. You point it at a URL — there is no `startDevServer`, no proxy, no fixture harness built in. It connects to whatever origin you navigate to.

## Connection model & URL resolution

Because browscript doesn't start a server, connection is by URL only. The resolution rule is simple:

> `goto` (and `url`) resolve relative references against the browser's **current page URL** (`page.url()`), not against a configured base.

```ts
// what happens inside the `goto` action
const target = new URL(val, page.url()).href;
await page.goto(target);
```

Playwright's `page.goto()` requires an absolute URL — it passes the string straight to the browser's navigate protocol. So browscript resolves relatives explicitly against the current page.

**Consequences:**

- The **first `goto` in a run must be absolute** (e.g. `goto: http://localhost:3000/login`). The page starts at `about:blank`, and a relative `goto` issued there fails fast with a clear error.
- Path-absolute relatives (`/dashboard`) cleanly replace the prior path and query per RFC 3986.
- There is **no `url:` YAML key and no `--url` CLI flag**. The `baseUrl` concept survives only as an optional library parameter (see [Library API](#library-api)) that seeds the initial navigation.

## YAML structure

A browscript file is a tree of named nodes:

- A key whose value is a **map** is a *group* containing more nodes.
- A key whose value is a **list** is an executable *test case* — a list of action groups, run in order.
- Top-level keys may be executable test cases directly.
- Nested group names are flattened into the displayed test name with ` > `.
- A test case must contain at least one action group — an empty list is an invalid DSL and fails fast.

```yaml
login:                       # group
  login successfully:        # case -> "login > login successfully"
    - goto: http://localhost:3000/login
      fill:
        "input[name=password]": demo
      click: "button[type=submit]"
      has: .logout
    - goto: /dashboard       # relative; resolves against the current URL
      has:
        h1: Dashboard

clear cache:                 # a top-level case -> "clear cache"
  - goto: http://localhost:3000/admin
    click: button.purge
```

## Action-group reference

Each test case is a list of **action groups**. Within one action group, actions run in **YAML key order**. A list of action groups runs top-to-bottom. If `goto` is omitted, the group continues from the current page.

| Key | Value | Behavior |
|---|---|---|
| `goto` | URL string | Navigate. Absolute, or relative (resolves against the current page URL). |
| `fill` | selector → value map | Type into each matched input, in YAML order. |
| `select` | selector → value map | Pick an `<option>`; value is a string or array of strings. |
| `click` | selector target | Click; auto-waits for the target to be visible, stable, and enabled. |
| `wait` | selector target | Wait for the target to become visible. |
| `url` | pathname string | Assert the pathname after navigation/redirects; origin and query are ignored. |
| `status` | number | Assert the HTTP status of the `goto` **in the same group**. |
| `has` | selector target | Assert existence (waits up to the timeout). |
| `no` | selector target | Assert non-existence. |
| `js` | string | Evaluate JS in the page and print the result. |
| `timeout` | number (ms) | Per-group timeout override. |

> **`status` is group-scoped.** The HTTP response is captured by the `goto` in the same action group and discarded afterward, so `status` must sit alongside its `goto`. If you split them across groups, `status` sees no response.

> **`js` syntax.** A single-line string is evaluated as an **expression** (`document.title`). A multi-line string is run as an **async function body** — use `return`:
> ```yaml
> - js: |
>     const n = document.querySelectorAll("li").length;
>     return n * 2;
> ```
> jQuery is auto-injected if `window.jQuery` is missing, so `$` is available out of the box. (Injection fetches jQuery from a CDN, so it needs network access unless the page already provides jQuery.)

## Selector targets

The keys `click`, `wait`, `has`, and `no` accept a flexible selector target:

- **String** — a CSS selector. `"button[type=submit]"`.
- **Object** — `{ selector: text | text[] }`. Each text must appear somewhere under that selector. Multi-key objects define multiple targets, evaluated in YAML order.
- **Array** — a list of any of the above, evaluated in order.

```yaml
has:
  h1: Dashboard              # selector "h1" must contain "Dashboard"
  "ul.todos":
    - buy milk               # ...and contain both these texts
    - walk dog
```

For whole-page text assertions, use `body` as the selector: `has: { body: "Welcome" }`.

## Timeouts

The default action-group timeout is derived from the run mode:

- **Headless:** `5000` ms
- **Headed:** `300000` ms (5 minutes)

A per-group `timeout:` key overrides the default for that group:

```yaml
- wait: .results
  timeout: 60000            # wait up to 60s instead of the mode default
```

`wait` timing out is a failure (fail-fast). The long headed default is deliberate: combined with headed mode it lets `wait` serve as a **human-handoff** tool — see below.

## Human-assist

Two opt-in mechanisms help with manual steps (login, captcha, OTP). There is deliberately **no `pause` action**.

1. **Headed mode** — the CLI defaults to a *visible* browser (`headless: false`); pass `--headless` for CI. The library defaults to `headless: true`. Headed mode also stretches the default timeout to 5 minutes.
2. **Persistent profile** — `--user-data-dir <dir>` (CLI) or `userDataDir` (library) uses a persistent browser context, so cookies, session, and `localStorage` survive across runs. Log in once (scripted or by hand in a headed run) and it sticks.

**Handoff workflow:** run headed with `--user-data-dir`, and `wait:` on a selector that appears only after the human completes the manual step (e.g. `.logged-in`). The script blocks up to the 5-minute headed default while the human acts, then continues automatically.

## CLI

```
browscript [--headless] [--user-data-dir <dir>] [-v|--verbose] <files...>
```

- `<files...>` — one or more `.yaml` paths or glob patterns. **Required.** Omitting files is a usage error.
- Defaults to **headed** (browser visible). `--headless` opts into headless.
- `--user-data-dir <dir>` — persistent profile.
- `-v` / `--verbose` — stream browser console messages, warnings, and errors.
- No `--url`, no `--timeout` (those live in the YAML / are mode-derived).

**Exit codes:** `0` if all cases pass; `1` on any failure, invalid DSL, no files supplied, or a glob that matches nothing.

The CLI has no `baseUrl`, so your **first `goto` must be absolute**. Subsequent gotos may be relative.

## Library API

```ts
import { runTests, type RunOptions } from "browscript";

export interface RunOptions {
  testFiles: string[];    // required — paths to .yaml files
  baseUrl?: string;       // optional — page.goto(baseUrl) once before tests
  headless?: boolean;     // default true (the CLI overrides to false)
  userDataDir?: string;   // optional — persistent profile
  verbose?: boolean;      // optional — stream browser console
}

const allPassed: boolean = await runTests({ testFiles: ["test/app.test.yaml"] });
```

- Returns a `Promise<boolean>`: `true` if every case passed, `false` otherwise.
- `baseUrl` is **library-only**. When set, browscript performs a single `page.goto(baseUrl)` before any test, seeding an absolute origin so subsequent relative `goto`s resolve. Intended for programmatic callers with a dynamic host (e.g. a dev server on a random port).
- `headless` defaults to `true` for the library (automated test integration); the CLI overrides it to `false`.

Node users wrap `runTests` in vitest/jest and assert on the boolean; Deno users wrap it in `Deno.test`.

## Error handling & exit codes

- **Invalid DSL** — fails fast with the YAML path and the expected shape (raised inside the tree flattener). The library resolves to `false` (it does not reject); the CLI exits `1`.
- **First failure stops the run** — fail-fast across all files. No continue-on-failure in v1.
- **Robust cleanup** — on any error (invalid DSL or a thrown action), `runTests` logs the message, resolves `false`, and always closes the browser context. A launch failure (e.g. the browser binary is missing) rejects and is surfaced by the CLI as exit `1`.
- **CLI** — exits `1` when files are missing or no files are supplied.
