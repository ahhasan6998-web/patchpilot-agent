# PatchPilot

PatchPilot is an agentic code-repair system. You paste a buggy JavaScript function and a set of test cases; an LLM agent loops through think, call the `run_tests` tool with a candidate fix, observe the pass/fail output, and revise, until every test passes or the step budget runs out. Every step is recorded as a trajectory (thought, tool call, tool result, timing) and shown in a step-by-step viewer with a final line diff. It is built to showcase agent-loop design, tool use, safety guards and trajectory logging.

Live demo: <LIVE_URL>

## Features

- Agent loop with a single tool (`run_tests`) and a configurable step budget (1-10, default 6)
- Code runs in a throwaway browser Web Worker sandbox with a hard 2s timeout, never in the Worker
- Live trajectory timeline: expandable thought, patch, per-test green/red results, latency
- Final status banner: Solved in N steps / Budget exhausted / Loop detected / Error / Stopped
- Hand-written LCS line diff of original vs best patch
- Download trajectory as JSON
- 4 built-in buggy examples (binary search, FizzBuzz, palindrome, flatten)
- Strict server-side validation, size caps, trajectory truncation, loop detection
- Light and dark theme, responsive layout, no frontend framework

## Architecture

```mermaid
sequenceDiagram
    participant B as Browser (orchestrator)
    participant W as Worker /api/agent/step
    participant L as Workers AI model
    participant S as Web Worker sandbox
    loop until solved, budget exhausted or loop detected
        B->>W: task + trajectory so far
        W->>W: validate, truncate old observations, build prompt
        W->>L: messages
        L-->>W: JSON action (retry once if malformed)
        W-->>B: tool_call(code) or final(code, summary)
        B->>S: run_tests(code, tests), fresh worker, 2s timeout
        S-->>B: per-test pass/fail, actual vs expected
        B->>B: append step, check loop and pass state
    end
```

The Worker is stateless: it only turns a task and a trajectory into the next action. The browser owns the loop, the sandbox and the trajectory.

## The agent loop and stopping conditions

1. Browser sends `{task, trajectory}` to `POST /api/agent/step`.
2. The model returns one action: `tool_call` with a candidate patch, or `final` with a summary.
3. The patch is executed in a fresh Web Worker; the result is formatted concisely and appended to the trajectory.
4. Repeat. The loop stops when:
   - **Solved**: all tests pass (checked by the sandbox, not by trusting the model)
   - **Budget exhausted**: the step budget is used up
   - **Loop detected**: the agent proposes a patch identical (ignoring whitespace) to an earlier one
   - **Error**: the API call fails (including 502 after repeated malformed model output)
   - **Stopped**: the user pressed Stop

## Trajectory JSON schema

```json
{
  "version": 1,
  "startedAt": "ISO-8601",
  "model": "@cf/qwen/qwen2.5-coder-32b-instruct",
  "status": "solved | exhausted | loop | error | stopped",
  "task": { "code": "...", "functionName": "...", "tests": [{ "name": "", "args": [], "expected": null }] },
  "finalCode": "best patch (most tests passing)",
  "steps": [
    {
      "index": 1,
      "thought": "short hypothesis",
      "tool": "run_tests | final",
      "code": "candidate source",
      "summary": "only on final",
      "result": {
        "passed": 3, "total": 5, "ms": 2,
        "fatal": "set on compile error or timeout",
        "results": [{ "name": "", "pass": false, "actual": "", "expected": "", "error": "" }]
      },
      "modelLatencyMs": 840,
      "note": "e.g. loop detection or request failure"
    }
  ]
}
```

## Safety design

- **No execution in the Worker.** Cloudflare Workers forbid `eval` / `new Function`, and running untrusted model output server-side is risky anyway. Code runs in the visitor's browser instead.
- **Sandbox.** Each run uses a fresh Web Worker (no DOM, no shared state). `fetch`, `XMLHttpRequest`, `WebSocket` and similar APIs are removed as a best-effort measure before the code runs. The host calls `terminate()` after 2 seconds, which stops infinite loops. Exceptions are caught and reported as test errors.
- **Size caps.** Code 8000 chars, tests JSON 8000 chars and 50 tests, instructions 500 chars, per-step fields capped; oversized requests get 400.
- **Trajectory caps.** The server rejects trajectories longer than 10 steps and never trusts client step counts; old observations are truncated and old patches omitted before prompting.
- **Output validation.** Model output is validated with Zod; JSON is tried first, a fenced code block is the fallback, one retry with corrective feedback, then 502.
- **Loop detection** stops the agent from burning budget on repeated patches.

Note: the browser sandbox protects the server, not the user's own tab from a determined malicious snippet. Only run code you are comfortable executing locally.

## API reference

`POST /api/agent/step`

Request:

```json
{
  "task": { "code": "...", "functionName": "f", "tests": [{ "name": "t", "args": [1], "expected": 1 }], "instructions": "optional" },
  "trajectory": [{ "thought": "...", "code": "...", "observation": "1/5 tests passed\nFAIL ..." }]
}
```

Responses:

- `200` `{ "action": { "type": "tool_call", "tool": "run_tests", "thought", "code" } | { "type": "final", "thought", "code", "summary" }, "model", "latencyMs" }`
- `400` `{ "error" }` invalid body, oversized input, or trajectory longer than 10
- `502` `{ "error" }` model failed to produce a valid action after one retry

`GET /api/health` returns `{ ok, model }`.

## Local development

```bash
npm install
npm run dev      # builds the frontend to dist/ and starts wrangler dev
```

Workers AI needs a Cloudflare account; `wrangler dev` uses remote AI and asks you to log in. The model is set in `src/config.ts` (default `@cf/qwen/qwen2.5-coder-32b-instruct`; alternative `@cf/meta/llama-3.3-70b-instruct-fp8-fast`).

Deploy: `npm run deploy`.

## Testing

```bash
npm run typecheck
npm test
```

Vitest covers the prompt builder, model-output parser, trajectory truncation, deep-equal and test runner, loop detection, line diff, and the `/api/agent/step` route with a mocked `env.AI.run` (tool_call, final, malformed then retry, repeated malformed 502, oversized 400, too-long trajectory 400).

## Tech stack

TypeScript, Hono, Zod, Cloudflare Workers + Workers AI + static assets, esbuild, Vitest, vanilla HTML/CSS frontend.

## License

MIT
