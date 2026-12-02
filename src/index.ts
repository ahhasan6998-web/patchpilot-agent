import { Hono } from "hono";
import { z } from "zod";
import { MAX_OUTPUT_TOKENS, MODEL, TEMPERATURE } from "./config";
import { parseModelOutput } from "./lib/parser";
import { buildMessages, type ChatMessage } from "./lib/prompt";
import { LIMITS, type AgentAction, type Task } from "./shared/types";

export interface Env {
  AI: { run(model: string, input: unknown): Promise<unknown> };
}

const stepRequest = z.object({
  task: z.object({
    code: z.string().min(1).max(LIMITS.code),
    functionName: z.string().regex(/^[A-Za-z_$][\w$]*$/).max(64),
    tests: z
      .array(z.object({ name: z.string().max(120), args: z.array(z.unknown()), expected: z.unknown() }))
      .min(1)
      .max(LIMITS.tests)
      .refine((t) => JSON.stringify(t).length <= LIMITS.testsJson, "tests JSON too large"),
    instructions: z.string().max(LIMITS.instructions).optional(),
  }),
  trajectory: z
    .array(
      z.object({
        thought: z.string().max(LIMITS.thought),
        code: z.string().max(LIMITS.code),
        observation: z.string().max(LIMITS.observation),
      }),
    )
    .max(LIMITS.trajectory, `trajectory too long (max ${LIMITS.trajectory} steps)`),
});

/** Normalise the different shapes Workers AI models return into plain text. */
function extractText(res: unknown): string {
  const r = res as { response?: unknown; choices?: { message?: { content?: string } }[] } | null;
  const v = r?.response ?? r?.choices?.[0]?.message?.content;
  if (typeof v === "string") return v;
  return v && typeof v === "object" ? JSON.stringify(v) : "";
}

async function nextAction(env: Env, messages: ChatMessage[]): Promise<AgentAction | null> {
  let msgs = messages;
  for (let attempt = 0; attempt < 2; attempt++) {
    let text = "";
    try {
      text = extractText(await env.AI.run(MODEL, { messages: msgs, max_tokens: MAX_OUTPUT_TOKENS, temperature: TEMPERATURE }));
    } catch {
      continue;
    }
    const parsed = parseModelOutput(text);
    if (parsed.ok) return parsed.action;
    msgs = [
      ...messages,
      { role: "assistant", content: text.slice(0, 2000) },
      { role: "user", content: `That was not a valid action (${parsed.error}). Reply with ONLY one JSON object as specified.` },
    ];
  }
  return null;
}

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true, model: MODEL }));

app.post("/api/agent/step", async (c) => {
  const raw = await c.req.json().catch(() => null);
  const parsed = stepRequest.safeParse(raw);
  if (!parsed.success) {
    const error = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    return c.json({ error }, 400);
  }
  const { task, trajectory } = parsed.data;
  const started = Date.now();
  const action = await nextAction(c.env, buildMessages(task as Task, trajectory));
  if (!action) return c.json({ error: "Model failed to produce a valid action" }, 502);
  return c.json({ action, model: MODEL, latencyMs: Date.now() - started });
});

export default app;
