import type { TestCase, TestReport } from "../shared/types";

export const TIMEOUT_MS = 2000;

/** Run code in a fresh Web Worker; terminate it after TIMEOUT_MS (catches infinite loops). */
export function runInSandbox(code: string, functionName: string, tests: TestCase[]): Promise<TestReport> {
  return new Promise((resolve) => {
    const worker = new Worker("/sandbox.js");
    const start = Date.now();
    const done = (r: TestReport) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(r);
    };
    const fatal = (msg: string): TestReport => ({ passed: 0, total: tests.length, results: [], fatal: msg, ms: Date.now() - start });
    const timer = setTimeout(() => done(fatal(`Timed out after ${TIMEOUT_MS}ms (possible infinite loop)`)), TIMEOUT_MS);
    worker.onmessage = (e: MessageEvent<TestReport>) => done(e.data);
    worker.onerror = (e) => done(fatal(e.message || "Worker error"));
    worker.postMessage({ code, functionName, tests });
  });
}
