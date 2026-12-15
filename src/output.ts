/**
 * Messages besides a command's own output. The global `--quiet` and `--debug`
 * flags reach them through DUMMIE_DEBUG and DUMMIE_QUIET, set in cli.ts before any
 * action runs (named for dummie, so a DEBUG or QUIET set for other tools has no effect).
 */

/** A note on stderr, such as "Copied to the clipboard."; `--quiet` hides it. */
export function notice(message: string): void {
  if (process.env.DUMMIE_QUIET !== "true") console.error(message);
}

/** The text of an error for an "Error: ..." line; with `--debug`, the stack frames follow it. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const frames = error.stack?.split("\n").filter((line) => /^\s+at /.test(line)) ?? [];
  return process.env.DUMMIE_DEBUG === "true" && frames.length > 0
    ? [error.message, ...frames].join("\n")
    : error.message;
}
