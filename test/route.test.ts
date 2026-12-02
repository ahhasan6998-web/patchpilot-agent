import { describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { LIMITS } from "../src/shared/types";

const task = { code: "function f(a){return a}", functionName: "f", tests: [{ name: "t", args: [1], expected: 1 }] };
const call = (body: unknown, run: (...a: any[]) => Promise<unknown>) =>
  app.request("/api/agent/step", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, { AI: { run } });
const toolCall = JSON.stringify({ type: "tool_call", tool: "run_tests", thought: "try", code: "function f(a){return a}" });

describe("POST /api/agent/step", () => {
  it("returns a tool_call", async () => {
    const run = vi.fn().mockResolvedValue({ response: toolCall });
    const res = await call({ task, trajectory: [] }, run);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.action).toMatchObject({ type: "tool_call", tool: "run_tests" });
    expect(body.model).toBe("@cf/qwen/qwen2.5-coder-32b-instruct");
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![0]).toBe("@cf/qwen/qwen2.5-coder-32b-instruct");
  });
  it("returns a final action", async () => {
    const run = vi.fn().mockResolvedValue({ response: JSON.stringify({ type: "final", thought: "done", code: "x", summary: "fixed" }) });
    const body = (await (await call({ task, trajectory: [{ thought: "a", code: "b", observation: "1/1 tests passed" }] }, run)).json()) as any;
    expect(body.action).toMatchObject({ type: "final", summary: "fixed" });
  });
  it("retries once after malformed output", async () => {
    const run = vi.fn().mockResolvedValueOnce({ response: "blah" }).mockResolvedValueOnce({ response: toolCall });
    const res = await call({ task, trajectory: [] }, run);
    expect(res.status).toBe(200);
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1]![1].messages.at(-1).content).toContain("not a valid action");
  });
  it("returns 502 after repeated malformed output", async () => {
    const run = vi.fn().mockResolvedValue({ response: "still nothing" });
    const res = await call({ task, trajectory: [] }, run);
    expect(res.status).toBe(502);
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("returns 400 for oversized code", async () => {
    const run = vi.fn();
    const res = await call({ task: { ...task, code: "x".repeat(LIMITS.code + 1) }, trajectory: [] }, run);
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });
  it("returns 400 for oversized tests and bad names", async () => {
    const big = [{ name: "t", args: ["x".repeat(LIMITS.testsJson)], expected: 1 }];
    expect((await call({ task: { ...task, tests: big }, trajectory: [] }, vi.fn())).status).toBe(400);
    expect((await call({ task: { ...task, functionName: "a;b" }, trajectory: [] }, vi.fn())).status).toBe(400);
  });
  it("returns 400 for too-long trajectory", async () => {
    const entry = { thought: "t", code: "c", observation: "o" };
    const run = vi.fn();
    const res = await call({ task, trajectory: Array(LIMITS.trajectory + 1).fill(entry) }, run);
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toContain("trajectory too long");
    expect(run).not.toHaveBeenCalled();
  });
  it("returns 400 for invalid JSON", async () => {
    const res = await app.request("/api/agent/step", { method: "POST", body: "nope" }, { AI: { run: vi.fn() } });
    expect(res.status).toBe(400);
  });
});
