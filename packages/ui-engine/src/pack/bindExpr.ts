/**
 * Safely resolves a dot-separated field path from a binding scope.
 * Never uses `eval` or `new Function`.
 */
export function readBindPath(scope: Record<string, unknown>, path: string): unknown {
  const segments = path.trim().split(".");
  let current: unknown = scope;
  for (const seg of segments) {
    if (!seg || current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[seg];
  }
  return current;
}

/**
 * Evaluates a tiny, safe boolean expression for `data-bind-class` / `data-bind-visible`:
 * supports `flag`, `!flag`, `field<num`, `field<=num`, `field>num`, `field>=num`, `field==val`, `field!=val`.
 */
export function evaluateBindCondition(
  scope: Record<string, unknown>,
  rawExpr: string,
): boolean {
  const expr = rawExpr.trim();
  if (!expr) return false;

  if (expr.startsWith("!")) {
    return !readBindPath(scope, expr.slice(1));
  }

  const cmp = expr.match(/^([a-zA-Z0-9_.-]+)\s*(<=|>=|==|!=|<|>)\s*(.+)$/);
  if (cmp) {
    const leftVal = readBindPath(scope, cmp[1]!);
    const op = cmp[2]!;
    const rawRight = cmp[3]!.trim().replace(/^['"]|['"]$/g, "");
    const rightNum = Number(rawRight);
    const leftNum = Number(leftVal);
    const useNum = rawRight !== "" && Number.isFinite(rightNum) && Number.isFinite(leftNum);

    switch (op) {
      case "<": return useNum && leftNum < rightNum;
      case "<=": return useNum && leftNum <= rightNum;
      case ">": return useNum && leftNum > rightNum;
      case ">=": return useNum && leftNum >= rightNum;
      case "==": return useNum ? leftNum === rightNum : String(leftVal) === rawRight;
      case "!=": return useNum ? leftNum !== rightNum : String(leftVal) !== rawRight;
    }
  }

  return Boolean(readBindPath(scope, expr));
}

const SAFE_CSS_UNIT = /^(px|%|em|rem|vw|vh|vmin|vmax|deg|rad|turn|ms|s|ch|cqw|cqh|cqi|cqb)$/i;
const NUMERIC_STRING = /^-?\d+(\.\d+)?$/;

/**
 * Formats a `data-bind-style` value with an optional CSS unit suffix (e.g. `px`).
 * Avoids double-appending units if the value already contains one.
 */
export function formatBoundStyleValue(val: unknown, unit = ""): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    return unit && SAFE_CSS_UNIT.test(unit) ? `${val}${unit}` : String(val);
  }
  const str = String(val).trim();
  if (!str) return "";
  if (unit && SAFE_CSS_UNIT.test(unit) && NUMERIC_STRING.test(str)) {
    return `${str}${unit}`;
  }
  return str;
}
