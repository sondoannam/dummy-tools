/**
 * Messages besides a command's own output. The global `--quiet` and `--debug`
 * flags reach them through the environment, set in cli.ts before any action runs.
 */

/** A note on stderr, such as "Copied to the clipboard."; `--quiet` hides it. */
export function notice(message: string): void {
  if (process.env.QUIET !== "true") console.error(message);
}

/** The text of an error for an "Error: ..." line; with `--debug`, the stack frames follow it. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const frames = error.stack?.split("\n").filter((line) => /^\s+at /.test(line)) ?? [];
  return process.env.DEBUG === "true" && frames.length > 0
    ? [error.message, ...frames].join("\n")
    : error.message;
}
