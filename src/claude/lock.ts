import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { StoreError } from "./errors";

/**
 * One writer at a time: the CLI and the desktop app both write the store, so each
 * write holds `<store root>/.lock`. A lock left by a process that died is reported,
 * never broken silently; `dummie claude unlock` clears it.
 */

export interface LockHolder {
  pid: number;
  host: string;
  /** ISO time the lock was taken. */
  started: string;
  /** What holds it, such as "apply". */
  command: string;
  token: string;
}

/** How long a writer waits for another one to finish before giving up (tests shorten it). */
export const lockTiming = { waitMs: 3000, pollMs: 100 };
/** A lock older than this is reported as possibly stale even when its process is unknown. */
const STALE_MS = 10 * 60 * 1000;

export function lockPath(root: string): string {
  return path.join(root, ".lock");
}

/** Locks this process holds, by root, so nested writes (add, then apply) do not wait on themselves. */
const held = new Map<string, { token: string; depth: number }>();

/** Run `fn` while holding the store lock. */
export function withLock<T>(root: string, command: string, fn: () => T): T {
  const key = path.resolve(root);
  const mine = held.get(key);
  if (mine) {
    mine.depth++;
    try {
      return fn();
    } finally {
      mine.depth--;
    }
  }
  const token = acquire(key, command);
  held.set(key, { token, depth: 1 });
  try {
    return fn();
  } finally {
    held.delete(key);
    release(key, token);
  }
}

function acquire(root: string, command: string): string {
  const file = lockPath(root);
  fs.mkdirSync(root, { recursive: true });
  const holder: LockHolder = {
    pid: process.pid,
    host: os.hostname(),
    started: new Date().toISOString(),
    command,
    token: randomUUID(),
  };
  const deadline = Date.now() + lockTiming.waitMs;
  for (;;) {
    try {
      fs.writeFileSync(file, `${JSON.stringify(holder)}\n`, { flag: "wx" });
      return holder.token;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const other = readLock(root);
    if (other && isStale(other)) throw lockedError(other, true);
    if (Date.now() >= deadline) throw lockedError(other, false);
    sleep(lockTiming.pollMs);
  }
}

function release(root: string, token: string): void {
  // Only remove the lock if it is still ours (unlock --force may have replaced it)
  if (readLock(root)?.token === token) fs.rmSync(lockPath(root), { force: true });
}

/** The current holder, or undefined when the store is not locked. */
export function readLock(root: string): LockHolder | undefined {
  let text: string;
  try {
    text = fs.readFileSync(lockPath(root), "utf8");
  } catch {
    return undefined;
  }
  try {
    const value = JSON.parse(text) as Partial<LockHolder>;
    return {
      pid: typeof value.pid === "number" ? value.pid : 0,
      host: typeof value.host === "string" ? value.host : "",
      started: typeof value.started === "string" ? value.started : "",
      command: typeof value.command === "string" ? value.command : "unknown",
      token: typeof value.token === "string" ? value.token : "",
    };
  } catch {
    // A half-written lock file: treat it as held by an unknown process
    return { pid: 0, host: "", started: "", command: "unknown", token: "" };
  }
}

/** True when the holder's process is gone (same machine) or the lock is very old. */
export function isStale(holder: LockHolder, now = Date.now()): boolean {
  if (holder.host === os.hostname() && holder.pid > 0) return !processAlive(holder.pid);
  const started = Date.parse(holder.started);
  return Number.isFinite(started) && now - started > STALE_MS;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function lockedError(holder: LockHolder | undefined, stale: boolean): StoreError {
  const who = holder
    ? `"${holder.command}" (pid ${holder.pid || "?"}${holder.host ? ` on ${holder.host}` : ""}${
        holder.started ? `, since ${holder.started}` : ""
      })`
    : "another dummie";
  const next = stale
    ? "That process looks finished. Run `dummie claude unlock` to clear the lock."
    : "Try again when it finishes.";
  return new StoreError("STORE_LOCKED", `The store is in use by ${who}. ${next}`);
}

export interface UnlockResult {
  /** The lock that was removed, or undefined when there was none. */
  removed?: LockHolder;
}

/** Remove the lock. A lock whose process is still running needs `force`. */
export function unlock(root: string, force = false): UnlockResult {
  const holder = readLock(root);
  if (!holder) return {};
  if (!force && !isStale(holder)) {
    throw new StoreError(
      "STORE_LOCKED",
      `The lock belongs to "${holder.command}" (pid ${holder.pid}), which is still running. ` +
        "Use --force only if you are sure it is not writing the store.",
    );
  }
  fs.rmSync(lockPath(root), { force: true });
  return { removed: holder };
}

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
