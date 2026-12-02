/** Whitespace-insensitive normal form so cosmetic edits do not hide a repeat. */
export function normalizeCode(code: string): string {
  return code.replace(/\s+/g, "");
}

/** True if `code` is identical (modulo whitespace) to any earlier patch. */
export function isRepeatPatch(previous: string[], code: string): boolean {
  const n = normalizeCode(code);
  return previous.some((p) => normalizeCode(p) === n);
}
