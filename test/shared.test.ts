import { describe, expect, it } from "vitest";
import { deepEqual, formatReport, runTests, show } from "../src/shared/runner";
import { lineDiff } from "../src/shared/diff";
import { isRepeatPatch, normalizeCode } from "../src/lib/loop";
import { truncateTrajectory } from "../src/lib/truncate";
import { buildMessages } from "../src/lib/prompt";

describe("deepEqual", () => {
  it("handles primitives, NaN, nesting", () => {
    expect(deepEqual(1, 1)).toBe(true);
    expect(deepEqual(NaN, NaN)).toBe(true);
    expect(deepEqual([1, { a: [2] }], [1, { a: [2] }])).toBe(true);
    expect(deepEqual([1, 2], [1, 3])).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual([], {})).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
  });
});

describe("runTests / formatReport", () => {
  const tests = [
    { name: "add", args: [1, 2], expected: 3 },
    { name: "wrong", args: [2, 2], expected: 5 },
    { name: "throws", args: [0, 0], expected: 0 },
  ];
  it("reports pass, fail and thrown errors", async () => {
    const r = await runTests((a: number, b: number) => {
      if (a === 0) throw new TypeError("boom");
      return a + b;
    }, tests);
    expect(r.passed).toBe(1);
    expect(r.total).toBe(3);
    expect(r.results[1]).toMatchObject({ pass: false, actual: "4", expected: "5" });
    expect(r.results[2]!.error).toBe("TypeError: boom");
    const text = formatReport(r);
    expect(text).toContain("1/3 tests passed");
    expect(text).toContain("FAIL wrong: expected 5, got 4");
    expect(text).toContain("threw TypeError: boom");
  });
  it("clones args and formats fatal", async () => {
    const arr = [3, 1, 2];
    await runTests((a: number[]) => a.sort(), [{ name: "s", args: [arr], expected: [1, 2, 3] }]);
    expect(arr).toEqual([3, 1, 2]);
    expect(formatReport({ passed: 0, total: 1, results: [], fatal: "Timed out", ms: 0 })).toBe("ERROR: Timed out");
  });
  it("caps listed failures and shortens values", () => {
    const results = Array.from({ length: 12 }, (_, i) => ({ name: `t${i}`, pass: false, actual: "1", expected: "2" }));
    expect(formatReport({ passed: 0, total: 12, results, ms: 0 })).toContain("...and 4 more failures");
    expect(show("x".repeat(500)).length).toBeLessThan(130);
  });
});

describe("lineDiff", () => {
  it("marks adds, deletes and same lines", () => {
    const d = lineDiff("a\nb\nc", "a\nx\nc\nd");
    expect(d.map((l) => l.type + ":" + l.text)).toEqual(["same:a", "del:b", "add:x", "same:c", "add:d"]);
  });
  it("identical inputs have no changes", () => {
    expect(lineDiff("a\nb", "a\nb").every((l) => l.type === "same")).toBe(true);
  });
});

describe("loop detection", () => {
  it("ignores whitespace", () => {
    expect(normalizeCode("a  b\n c")).toBe("abc");
    expect(isRepeatPatch(["return  a + b;"], "return a+b;")).toBe(true);
    expect(isRepeatPatch(["return a;"], "return b;")).toBe(false);
    expect(isRepeatPatch([], "x")).toBe(false);
  });
});

describe("truncateTrajectory / buildMessages", () => {
  const hist = Array.from({ length: 4 }, (_, i) => ({ thought: `t${i}`, code: `code${i}`, observation: "o".repeat(1000) }));
  it("shrinks old entries, keeps recent", () => {
    const t = truncateTrajectory(hist);
    expect(t[0]!.code).toContain("omitted");
    expect(t[0]!.observation.length).toBeLessThan(260);
    expect(t[3]!.code).toBe("code3");
    expect(t[3]!.observation.length).toBe(1000);
  });
  it("builds alternating messages ending with a user turn", () => {
    const m = buildMessages({ code: "function f(){}", functionName: "f", tests: [{ name: "a", args: [], expected: 1 }] }, hist.slice(0, 2));
    expect(m.map((x) => x.role)).toEqual(["system", "user", "assistant", "user", "assistant", "user"]);
    expect(m[1]!.content).toContain("function f(){}");
    expect(m.at(-1)!.content).toContain("next JSON action");
  });
});
