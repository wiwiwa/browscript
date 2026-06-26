type SelectorTextMap = Record<string, string | string[]>;
export type SelectorTarget = string | SelectorTextMap | Array<string | SelectorTextMap>;

export function normalizeSelectorTargets(
  target: SelectorTarget | undefined,
): Array<[string, string | string[] | null]> {
  if (!target) return [];
  if (typeof target === "string") return [[target, null]];
  if (Array.isArray(target)) {
    const result: Array<[string, string | string[] | null]> = [];
    for (const item of target) {
      if (typeof item === "string") result.push([item, null]);
      else for (const [sel, texts] of Object.entries(item)) result.push([sel, texts]);
    }
    return result;
  }
  return Object.entries(target);
}
