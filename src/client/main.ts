import { lineDiff } from "../shared/diff";
import { formatReport } from "../shared/runner";
import { LIMITS, type AgentAction, type HistoryEntry, type TestCase, type TestReport } from "../shared/types";
import { isRepeatPatch } from "../lib/loop";
import { EXAMPLES } from "./examples";
import { runInSandbox } from "./sandbox-host";

type Status = "running" | "solved" | "exhausted" | "loop" | "error" | "stopped";
interface Step {
  index: number;
  action?: AgentAction;
  report?: TestReport;
  modelMs?: number;
  note?: string;
  open?: boolean;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
function h(tag: string, cls?: string, ...kids: (string | Node)[]): HTMLElement {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...kids);
  return el;
}

const els = {
  example: $<HTMLSelectElement>("example"),
  fn: $<HTMLInputElement>("fn"),
  code: $<HTMLTextAreaElement>("code"),
  tests: $<HTMLTextAreaElement>("tests"),
  budget: $<HTMLInputElement>("budget"),
  run: $<HTMLButtonElement>("run"),
  stop: $<HTMLButtonElement>("stop"),
  banner: $("banner"),
  timeline: $("timeline"),
  diff: $("diff"),
  download: $<HTMLButtonElement>("download"),
};

let steps: Step[] = [];
let status: Status | null = null;
let startedAt = "";
let taskSnapshot: { code: string; functionName: string; tests: TestCase[] } | null = null;
let bestCode = "";
let ctrl: AbortController | null = null;
let model = "";

EXAMPLES.forEach((e, i) => els.example.append(new Option(e.label, String(i))));
function loadExample(i: number) {
  const e = EXAMPLES[i]!;
  els.fn.value = e.functionName;
  els.code.value = e.code;
  els.tests.value = JSON.stringify(e.tests, null, 2);
}
els.example.onchange = () => loadExample(Number(els.example.value));
loadExample(0);

function setBanner(text: string, kind: string) {
  els.banner.textContent = text;
  els.banner.className = `banner ${kind}`;
}

function render() {
  els.timeline.replaceChildren(
    ...steps.map((s) => {
      const a = s.action;
      const ok = s.report && s.report.passed === s.report.total && s.report.total > 0;
      const d = h("details", "step") as HTMLDetailsElement;
      d.open = !!s.open;
      d.ontoggle = () => (s.open = d.open);
      const score = s.report ? (s.report.fatal ? "error" : `${s.report.passed}/${s.report.total}`) : s.note ? "skipped" : "...";
      const sum = h(
        "summary",
        "",
        h("span", "idx", `Step ${s.index}`),
        h("span", "tool", a ? (a.type === "final" ? "final" : "run_tests") : "model"),
        h("span", `pill ${s.report ? (ok ? "pass" : "fail") : ""}`, score),
        h("span", "lat", s.modelMs != null ? `model ${s.modelMs}ms${s.report ? ` · tests ${s.report.ms}ms` : ""}` : ""),
      );
      d.append(sum);
      if (s.note) d.append(h("p", "note", s.note));
      if (a) {
        d.append(h("div", "label", "Thought"), h("p", "thought", a.thought || "(none)"));
        d.append(h("div", "label", "Patch"), h("pre", "code", a.code));
        if (a.type === "final" && a.summary) d.append(h("div", "label", "Summary"), h("p", "", a.summary));
      }
      if (s.report) {
        d.append(h("div", "label", "Test results"));
        if (s.report.fatal) d.append(h("p", "res fail", s.report.fatal));
        const ul = h("ul", "results");
        for (const r of s.report.results) {
          ul.append(h("li", r.pass ? "res pass" : "res fail", `${r.pass ? "PASS" : "FAIL"} ${r.name}` + (r.pass ? "" : r.error ? ` - threw ${r.error}` : ` - expected ${r.expected}, got ${r.actual}`)));
        }
        d.append(ul);
      }
      return d;
    }),
  );
  const n = steps.length;
  const msg: Record<Status, [string, string]> = {
    running: [`Agent running... step ${n}`, "info"],
    solved: [`Solved in ${n} step${n === 1 ? "" : "s"}`, "ok"],
    exhausted: [`Budget exhausted after ${n} steps`, "warn"],
    loop: ["Loop detected: agent repeated an identical patch", "warn"],
    error: ["Error: see last step", "err"],
    stopped: ["Stopped by user", "warn"],
  };
  if (status) setBanner(...msg[status]);
  const show = steps.length > 0 && taskSnapshot;
  els.diff.replaceChildren(
    ...(show ? lineDiff(taskSnapshot!.code, bestCode || taskSnapshot!.code).map((l) => h("div", `dl ${l.type}`, (l.type === "add" ? "+ " : l.type === "del" ? "- " : "  ") + l.text)) : []),
  );
  els.download.disabled = steps.length === 0 || status === "running";
}

function readTask() {
  const functionName = els.fn.value.trim();
  const code = els.code.value;
  let tests: TestCase[];
  try {
    tests = JSON.parse(els.tests.value);
    if (!Array.isArray(tests) || !tests.every((t) => t && typeof t.name === "string" && Array.isArray(t.args))) throw new Error("tests must be [{name, args[], expected}]");
  } catch (e) {
    throw new Error(`Invalid tests JSON: ${(e as Error).message}`);
  }
  if (!/^[A-Za-z_$][\w$]*$/.test(functionName)) throw new Error("Invalid function name");
  if (!code.trim()) throw new Error("Code is empty");
  return { code, functionName, tests };
}

async function callStep(task: NonNullable<typeof taskSnapshot>, trajectory: HistoryEntry[], signal: AbortSignal) {
  const res = await fetch("/api/agent/step", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task, trajectory }), signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as { action: AgentAction; model: string };
}

async function runAgent() {
  let task: NonNullable<typeof taskSnapshot>;
  try {
    task = readTask();
  } catch (e) {
    return setBanner((e as Error).message, "err");
  }
  const budget = Math.min(10, Math.max(1, Math.floor(Number(els.budget.value)) || 6));
  els.budget.value = String(budget);
  steps = [];
  status = "running";
  taskSnapshot = task;
  bestCode = "";
  startedAt = new Date().toISOString();
  ctrl = new AbortController();
  els.run.disabled = true;
  els.stop.disabled = false;
  const history: HistoryEntry[] = [];
  let bestScore = -1;

  for (let i = 1; i <= Math.min(budget, LIMITS.trajectory); i++) {
    const step: Step = { index: i, open: true };
    steps.push(step);
    render();
    const t0 = performance.now();
    try {
      const out = await callStep(task, history, ctrl.signal);
      step.modelMs = Math.round(performance.now() - t0);
      step.action = out.action;
      model = out.model;
    } catch (e) {
      step.note = ctrl.signal.aborted ? "Cancelled" : `Request failed: ${(e as Error).message}`;
      status = ctrl.signal.aborted ? "stopped" : "error";
      break;
    }
    const code = step.action!.code;
    if (isRepeatPatch(steps.slice(0, -1).map((s) => s.action?.code ?? ""), code)) {
      step.note = "Identical to an earlier patch; tests not re-run.";
      status = "loop";
      break;
    }
    render();
    step.report = await runInSandbox(code, task.functionName, task.tests);
    if (!bestCode || step.report.passed > bestScore) (bestScore = step.report.passed), (bestCode = code);
    history.push({ thought: step.action!.thought, code, observation: formatReport(step.report) });
    if (step.report.total > 0 && step.report.passed === step.report.total) {
      status = "solved";
      break;
    }
    if (ctrl.signal.aborted) {
      status = "stopped";
      break;
    }
    step.open = false;
  }
  if (status === "running") status = "exhausted";
  els.run.disabled = false;
  els.stop.disabled = true;
  render();
}

els.run.onclick = () => void runAgent();
els.stop.onclick = () => ctrl?.abort();
els.download.onclick = () => {
  const data = {
    version: 1,
    startedAt,
    model,
    status,
    task: taskSnapshot,
    finalCode: bestCode,
    steps: steps.map((s) => ({
      index: s.index,
      thought: s.action?.thought ?? null,
      tool: s.action ? (s.action.type === "final" ? "final" : "run_tests") : null,
      code: s.action?.code ?? null,
      summary: s.action?.type === "final" ? s.action.summary : undefined,
      result: s.report ?? null,
      modelLatencyMs: s.modelMs ?? null,
      note: s.note,
    })),
  };
  const a = h("a") as HTMLAnchorElement;
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = "patchpilot-trajectory.json";
  a.click();
  URL.revokeObjectURL(a.href);
};
els.stop.disabled = true;
render();
