import { assertEquals, assertThrows } from "jsr:@std/assert";
import { flattenTestTree, isRecord, isActionGroupList } from "../src/tree.ts";

Deno.test("isRecord true for plain object", () => assertEquals(isRecord({}), true));
Deno.test("isRecord false for array", () => assertEquals(isRecord([]), false));
Deno.test("isRecord false for null", () => assertEquals(isRecord(null), false));
Deno.test("isRecord false for string", () => assertEquals(isRecord("x"), false));

Deno.test("isActionGroupList true for array of objects", () =>
  assertEquals(isActionGroupList([{ a: 1 }]), true));
Deno.test("isActionGroupList structurally true for empty array", () =>
  assertEquals(isActionGroupList([]), true));
Deno.test("isActionGroupList false for non-array", () =>
  assertEquals(isActionGroupList({}), false));

Deno.test("flattenTestTree keeps a top-level executable case", () => {
  const cases = flattenTestTree({ home: [{ goto: "/" }] });
  assertEquals(cases.map((c) => c.name), ["home"]);
  assertEquals(cases[0].groups, [{ goto: "/" }]);
});

Deno.test("flattenTestTree flattens nested groups with ' > '", () => {
  const cases = flattenTestTree({ a: { b: [{ goto: "/" }] } });
  assertEquals(cases.map((c) => c.name), ["a > b"]);
});

Deno.test("flattenTestTree flattens multiple siblings in order", () => {
  const cases = flattenTestTree({ a: [{ goto: "/" }], b: { c: [{ goto: "/" }] } });
  assertEquals(cases.map((c) => c.name), ["a", "b > c"]);
});

Deno.test("flattenTestTree throws on non-object root", () => {
  assertThrows(() => flattenTestTree("nope"), Error, "must be an object");
});

Deno.test("flattenTestTree throws on an invalid leaf node", () => {
  assertThrows(() => flattenTestTree({ a: 42 }), Error, "expected object or action group list");
});

Deno.test("flattenTestTree throws on an empty action group list", () => {
  assertThrows(() => flattenTestTree({ a: [] }), Error, "must contain at least one action group");
});
