import { z } from "zod";
import { LIMITS, type AgentAction } from "../shared/types";

const thought = z.string().default("").transform((s) => s.slice(0, LIMITS.thought));

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tool_call"), tool: z.literal("run_tests").default("run_tests"), thought, code: z.string().min(1) }),
  z.object({ type: z.literal("final"), thought, code: z.string().min(1), summary: z.string().default("") }),
]);

export type ParseResult = { ok: true; action: AgentAction } | { ok: false; error: string };

const FENCE = /```([a-zA-Z]*)\s*\n([\s\S]*?)```/;

/** Remove a wrapping markdown fence from a code string, if present. */
export function stripFences(code: string): string {
  const m = code.trim().match(/^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/);
  return (m ? m[1]! : code).trim();
}

function tryParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function extractJson(text: string): unknown {
  const t = text.trim();
  const direct = tryParse(t);
  if (direct !== undefined) return direct;
  const fenced = t.match(/```json\s*\n([\s\S]*?)```/i);
  if (fenced) {
    const v = tryParse(fenced[1]!.trim());
    if (v !== undefined) return v;
  }
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  return a >= 0 && b > a ? tryParse(t.slice(a, b + 1)) : undefined;
}

/** Parse raw model text into exactly one AgentAction: JSON first, fenced code block as fallback. */
export function parseModelOutput(text: string): ParseResult {
  let error = "no JSON object or code block found";
  const json = extractJson(text);
  if (json && typeof json === "object") {
    const r = actionSchema.safeParse(json);
    if (r.success) return { ok: true, action: { ...r.data, code: stripFences(r.data.code) } as AgentAction };
    error = r.error.issues.map((i) => `${i.path.join(".") || "root"}: ${i.message}`).join("; ");
  }
  const block = text.match(FENCE);
  if (block && block[1]!.toLowerCase() !== "json" && block[2]!.trim()) {
    const before = text.slice(0, block.index).trim().slice(0, LIMITS.thought);
    return { ok: true, action: { type: "tool_call", tool: "run_tests", thought: before, code: block[2]!.trim() } };
  }
  return { ok: false, error };
}
