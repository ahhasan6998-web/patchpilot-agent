export interface TestCase {
  name: string;
  args: unknown[];
  expected: unknown;
}

export interface TestResult {
  name: string;
  pass: boolean;
  actual: string;
  expected: string;
  error?: string;
}

export interface TestReport {
  passed: number;
  total: number;
  results: TestResult[];
  /** Set when nothing could run (compile error, timeout, missing function). */
  fatal?: string;
  ms: number;
}

export interface Task {
  code: string;
  functionName: string;
  tests: TestCase[];
  instructions?: string;
}

/** One completed agent step as sent back to the model. */
export interface HistoryEntry {
  thought: string;
  code: string;
  observation: string;
}

export type AgentAction =
  | { type: "tool_call"; tool: "run_tests"; thought: string; code: string }
  | { type: "final"; thought: string; code: string; summary: string };

export const LIMITS = {
  code: 8000,
  testsJson: 8000,
  tests: 50,
  instructions: 500,
  thought: 1000,
  observation: 4000,
  trajectory: 10,
} as const;
