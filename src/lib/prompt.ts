import { truncateTrajectory } from "./truncate";
import type { HistoryEntry, Task } from "../shared/types";

export const SYSTEM_PROMPT = `You are PatchPilot, an autonomous JavaScript bug-fixing agent.

You get a buggy function and test cases. You can call exactly one tool:
- run_tests(code): runs the given COMPLETE JavaScript source (it must define the target function) against all tests in a sandbox and returns per-test pass/fail with actual vs expected values.

Each turn, output exactly ONE JSON object and nothing else:
- To try a fix: {"type":"tool_call","tool":"run_tests","thought":"<one or two sentences>","code":"<complete function source>"}
- When the latest tool result shows all tests passing: {"type":"final","thought":"<short>","code":"<final source>","summary":"<what was wrong and how you fixed it>"}

Rules:
- Keep "thought" short (max 2 sentences): state your hypothesis about the bug.
- "code" must be plain JavaScript source (no markdown fences, no imports, no I/O), keeping the same function name and signature.
- Read the failing tests carefully and never resubmit a patch you already tried.
- Fix the root cause; do not hard-code test answers.`;

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export function buildMessages(task: Task, history: HistoryEntry[]): ChatMessage[] {
  const msgs: ChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];
  msgs.push({
    role: "user",
    content: [
      `Fix the function \`${task.functionName}\`.`,
      task.instructions ? `Extra instructions: ${task.instructions}` : "",
      "Buggy code:",
      task.code,
      "Tests (JSON):",
      JSON.stringify(task.tests),
      history.length === 0 ? "Respond with your first JSON action." : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });
  for (const h of truncateTrajectory(history)) {
    msgs.push({ role: "assistant", content: JSON.stringify({ type: "tool_call", tool: "run_tests", thought: h.thought, code: h.code }) });
    msgs.push({ role: "user", content: `Tool result for run_tests:\n${h.observation}\nRespond with the next JSON action.` });
  }
  return msgs;
}
