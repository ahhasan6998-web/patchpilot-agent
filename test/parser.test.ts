import { describe, expect, it } from "vitest";
import { parseModelOutput, stripFences } from "../src/lib/parser";

describe("parseModelOutput", () => {
  it("parses a plain tool_call", () => {
    const r = parseModelOutput('{"type":"tool_call","tool":"run_tests","thought":"fix","code":"function f(){return 1}"}');
    expect(r).toEqual({ ok: true, action: { type: "tool_call", tool: "run_tests", thought: "fix", code: "function f(){return 1}" } });
  });
  it("parses final and defaults tool", () => {
    const f = parseModelOutput('{"type":"final","thought":"ok","code":"x","summary":"done"}');
    expect(f.ok && f.action.type).toBe("final");
    const t = parseModelOutput('{"type":"tool_call","code":"x"}');
    expect(t.ok && t.action).toMatchObject({ tool: "run_tests", thought: "" });
  });
  it("extracts JSON from prose and json fences", () => {
    expect(parseModelOutput('Sure!\n```json\n{"type":"tool_call","thought":"t","code":"c"}\n```').ok).toBe(true);
    expect(parseModelOutput('Here: {"type":"tool_call","thought":"t","code":"c"} thanks').ok).toBe(true);
  });
  it("strips fences inside the code field", () => {
    const r = parseModelOutput(JSON.stringify({ type: "tool_call", thought: "t", code: "```js\nfunction f(){}\n```" }));
    expect(r.ok && r.action.code).toBe("function f(){}");
    expect(stripFences("plain")).toBe("plain");
  });
  it("falls back to a fenced code block", () => {
    const r = parseModelOutput("I think the bug is the bound.\n```javascript\nfunction f(){return 2}\n```");
    expect(r).toMatchObject({ ok: true, action: { type: "tool_call", code: "function f(){return 2}", thought: "I think the bug is the bound." } });
  });
  it("rejects garbage and invalid schemas", () => {
    expect(parseModelOutput("no idea").ok).toBe(false);
    expect(parseModelOutput('{"type":"nope"}').ok).toBe(false);
    expect(parseModelOutput('{"type":"tool_call","code":""}').ok).toBe(false);
  });
});
