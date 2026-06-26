# Browscript

Write browser flows in YAML. Run them in a real browser.

`browscript` turns a declarative YAML file into browser automation and tests. Describe the steps — go here, fill this, click that, expect that element — and browscript drives a real browser through them. One file works as **automation** (side effects, no assertions) or as a **test** (with assertions, fail-fast, clean exit code). It never starts a server; you point it at any URL.

It runs natively in both Node (`npm install browscript`) and Deno (`npm:browscript`).

## A quick taste

```yaml
# login.yaml
login:
  - goto: http://localhost:3000/login
    fill:
      "input[name=email]": you@example.com
      "input[name=password]": secret
    click: "button[type=submit]"
    has: .logged-in
```

```bash
npx browscript login.yaml
```

A visible browser opens, fills the form, clicks submit, and checks for `.logged-in`. Add `--headless` and it runs silently in CI. That same file is your automation *and* your test.

## Install

No install required — run it directly with `npx`. Chromium is fetched automatically on first use:

```bash
npx browscript login.yaml
```

## Quick start

**As a CLI** — defaults to a visible browser; add `--headless` for CI:

```bash
browscript [--headless] [--user-data-dir <dir>] [-v|--verbose] <files...>
```

**As a library** — wrap it in your existing test runner (vitest, jest, `Deno.test`):

```ts
import { runTests } from "browscript";

const ok = await runTests({
  testFiles: ["test/app.test.yaml"],
  baseUrl: "http://localhost:3000",   // optional: seed an origin for relative gotos
});
```

Returns `true` if every case passed, `false` otherwise.

## Examples

A few things browscript is good at:

**Drive a multi-page flow.** Relative `goto`s continue from the current origin, and `no` checks what disappeared:

```yaml
checkout:
  - goto: http://localhost:3000/cart
    click: "a.checkout"
  - goto: /confirm
    has:
      h1: Order confirmed
    no: .cart
```

**Hand off to a human.** Run headed and `wait` on a selector that only appears after someone finishes a manual step (2FA, captcha). The headed timeout is 5 minutes:

```yaml
login with 2fa:
  - goto: http://localhost:3000/login
    fill:
      "input[name=password]": secret
    click: "button[type=submit]"
    wait: .verified
```

**Run JavaScript in the page.** `js` evaluates in the browser and prints the result:

```yaml
audit:
  - goto: http://localhost:3000/report
    js: document.querySelectorAll("tr.error").length
```

## Where to go next

- **[docs/Specification.md](docs/Specification.md)** — the full DSL reference: every action key, selector-target rules, timeout semantics, human-assist (headed mode + persistent profiles), CLI exit codes, and the library API.
- **[test/browscript.test.yaml](test/browscript.test.yaml)** — the dogfood suite; a real, CI-exercised example covering every action (relative gotos; runs in library mode).

## License

MIT
