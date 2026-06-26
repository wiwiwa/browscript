export interface TestCase {
  name: string;
  groups: Record<string, unknown>[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isActionGroupList(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.every(isRecord);
}

export function flattenTestTree(node: unknown, path: string[] = []): TestCase[] {
  if (!isRecord(node)) {
    throw new Error(`Invalid test file: ${path.join(" > ") || "root"} must be an object`);
  }

  const cases: TestCase[] = [];
  for (const [name, value] of Object.entries(node)) {
    const nextPath = [...path, name];
    if (isActionGroupList(value)) {
      if (value.length === 0) {
        throw new Error(`Invalid test case ${nextPath.join(" > ")}: must contain at least one action group`);
      }
      cases.push({ name: nextPath.join(" > "), groups: value });
      continue;
    }
    if (isRecord(value)) {
      cases.push(...flattenTestTree(value, nextPath));
      continue;
    }
    throw new Error(`Invalid test node ${nextPath.join(" > ")}: expected object or action group list`);
  }
  return cases;
}
