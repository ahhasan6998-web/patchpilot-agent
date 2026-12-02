// Runs inside a dedicated Web Worker. The host terminates it after a hard timeout.
import { runTests } from "../shared/runner";
import type { TestCase, TestReport } from "../shared/types";

const scope = self as any;

scope.addEventListener("message", async (e: MessageEvent<{ code: string; functionName: string; tests: TestCase[] }>) => {
  const { code, functionName, tests } = e.data;
  const fail = (fatal: string): TestReport => ({ passed: 0, total: tests.length, results: [], fatal, ms: 0 });
  let report: TestReport;
  try {
    // Best-effort: remove network/loader APIs before untrusted code runs.
    for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches"]) {
      try {
        scope[k] = undefined;
      } catch {}
    }
    const fn = new Function(`"use strict";\n${code}\n;return typeof ${functionName} === "function" ? ${functionName} : undefined;`)();
    report = fn ? await runTests(fn, tests) : fail(`Function "${functionName}" is not defined by the code`);
  } catch (err) {
    report = fail(`${err instanceof Error ? err.name + ": " + err.message : String(err)}`);
  }
  scope.postMessage(report);
});
