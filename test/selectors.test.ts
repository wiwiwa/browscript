import { assertEquals } from "jsr:@std/assert";
import { normalizeSelectorTargets } from "../src/selectors.ts";

Deno.test("normalizeSelectorTargets returns [] for undefined", () => {
  assertEquals(normalizeSelectorTargets(undefined), []);
});

Deno.test("normalizeSelectorTargets wraps a bare string as [[sel, null]]", () => {
  assertEquals(normalizeSelectorTargets("a"), [["a", null]]);
});

Deno.test("normalizeSelectorTargets entries a single-key object", () => {
  assertEquals(normalizeSelectorTargets({ h1: "Title" }), [["h1", "Title"]]);
});

Deno.test("normalizeSelectorTargets preserves insertion order for multi-key objects", () => {
  assertEquals(normalizeSelectorTargets({ a: "x", b: "y" }), [["a", "x"], ["b", "y"]]);
});

Deno.test("normalizeSelectorTargets preserves string[] texts", () => {
  assertEquals(normalizeSelectorTargets({ li: ["one", "two"] }), [["li", ["one", "two"]]]);
});

Deno.test("normalizeSelectorTargets handles an array of strings", () => {
  assertEquals(normalizeSelectorTargets(["a", "b"]), [["a", null], ["b", null]]);
});

Deno.test("normalizeSelectorTargets handles an array of objects", () => {
  assertEquals(normalizeSelectorTargets([{ a: "x" }, { b: "y" }]), [["a", "x"], ["b", "y"]]);
});

Deno.test("normalizeSelectorTargets handles a mixed array", () => {
  assertEquals(normalizeSelectorTargets(["a", { b: "y" }]), [["a", null], ["b", "y"]]);
});
