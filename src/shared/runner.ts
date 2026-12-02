import type { TestCase, TestReport, TestResult } from "./types";

/** Structural equality for JSON-like values (NaN equals NaN). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b || (a !== a && b !== b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

/** Short display string for a value. */
export function show(v: unknown, max = 120): string {
  let s: string;
  try {
    s = v === undefined ? "undefined" : (JSON.stringify(v) ?? String(v));
  } catch {
    s = String(v);
  }
  return s.length > max ? s.slice(0, max) + "..." : s;
}

/** Run every test against fn. Arguments are cloned so mutation cannot leak between tests. */
export async function runTests(fn: (...args: any[]) => unknown, tests: TestCase[]): Promise<TestReport> {
  const start = Date.now();
  const results: TestResult[] = [];
  for (const t of tests) {
    const base = { name: t.name, expected: show(t.expected) };
    try {
      const actual = await fn(...structuredClone(t.args));
      results.push({ ...base, pass: deepEqual(actual, t.expected), actual: show(actual) });
    } catch (e) {
      results.push({ ...base, pass: false, actual: "(threw)", error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
    }
  }
  const passed = results.filter((r) => r.pass).length;
  return { passed, total: tests.length, results, ms: Date.now() - start };
}

/** Concise text observation for the next prompt. */
export function formatReport(r: TestReport, maxFailures = 8): string {
  if (r.fatal) return `ERROR: ${r.fatal}`;
  const lines = [`${r.passed}/${r.total} tests passed`];
  const fails = r.results.filter((x) => !x.pass);
  for (const f of fails.slice(0, maxFailures)) {
    lines.push(f.error ? `FAIL ${f.name}: threw ${f.error}` : `FAIL ${f.name}: expected ${f.expected}, got ${f.actual}`);
  }
  if (fails.length > maxFailures) lines.push(`...and ${fails.length - maxFailures} more failures`);
  return lines.join("\n");
}
