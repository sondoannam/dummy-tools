import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { isStandalone } from "../version";
import { deepMerge, isPlainObject, readJson, writeJsonAtomic } from "./fsutil";
import {
  DEFAULT_PROFILE,
  overridePath,
  type Profile,
  type ProfilesFile,
  storeHome,
  storePaths,
} from "./store";

/**
 * Usage from Claude Code's status line (plan M4). Claude Code passes
 * `rate_limits.five_hour` and `rate_limits.seven_day` to a status line command for
 * Pro, Max and Ultra subscribers. `dummie claude statusline` records them per
 * profile and then runs the user's own status line, so nothing they had is lost.
 * No token is read and nothing is asked of Anthropic's servers.
 */

/** One limit window: 0 to 100, and when it resets (ISO). */
export interface UsageWindow {
  used: number;
  resets: string;
}

export interface UsageSample {
  at: string;
  fiveHour: number | null;
  week: number | null;
}

export interface UsageRecord {
  fiveHour: UsageWindow | null;
  week: UsageWindow | null;
  /** When Claude Code last reported these numbers (ISO). */
  seen: string;
}

export interface UsageView extends Omit<UsageRecord, "seen"> {
  profile: string;
  seen: string | null;
  /** True when this profile's status line goes through dummie. */
  tracking: boolean;
  /** Hourly samples of the last three days, oldest first. */
  history: UsageSample[];
}

/** A sample goes into the history at most this often, unless a number moved. */
const SAMPLE_EVERY_MS = 10 * 60 * 1000;
/** The history is cut back to its newest lines past this size. */
const HISTORY_MAX_BYTES = 256 * 1024;
const HISTORY_KEEP_LINES = 2000;
const HISTORY_DAYS = 3;
/** How long the user's own status line may take; Claude Code cancels slower ones anyway. */
const ORIGINAL_TIMEOUT_MS = 10_000;

export function usageDir(home = storeHome()): string {
  return path.join(storePaths(home).home, "usage");
}

function usageFiles(home: string, name: string) {
  const dir = usageDir(home);
  return { latest: path.join(dir, `${name}.json`), history: path.join(dir, `${name}.log`) };
}

function windowOf(raw: unknown): UsageWindow | null {
  if (!isPlainObject(raw)) return null;
  const used = Number(raw.used_percentage);
  const resets = Number(raw.resets_at);
  if (!Number.isFinite(used)) return null;
  return {
    used: Math.max(0, Math.min(100, used)),
    resets: Number.isFinite(resets) && resets > 0 ? new Date(resets * 1000).toISOString() : "",
  };
}

/** The limit windows in a status line input, or undefined when it has none. */
export function parseRateLimits(input: unknown): Omit<UsageRecord, "seen"> | undefined {
  if (!isPlainObject(input) || !isPlainObject(input.rate_limits)) return undefined;
  const fiveHour = windowOf(input.rate_limits.five_hour);
  const week = windowOf(input.rate_limits.seven_day);
  if (!fiveHour && !week) return undefined;
  return { fiveHour, week };
}

function lastLine(file: string): string | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    const length = Math.min(size, 4096);
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, size - length);
    return buf.toString("utf8").trimEnd().split("\n").pop();
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function readSamples(file: string): UsageSample[] {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out: UsageSample[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const s = JSON.parse(line) as UsageSample;
      if (typeof s.at === "string") out.push(s);
    } catch {
      // a line cut short by a cancelled status line
    }
  }
  return out;
}

/**
 * Record what a status line input says about a profile's limits. Returns the
 * record, or undefined when the input has no limits (then nothing is written, so
 * the last known numbers stay).
 */
export function recordUsage(
  home: string,
  name: string,
  input: unknown,
  now = new Date(),
): UsageRecord | undefined {
  const limits = parseRateLimits(input);
  if (!limits) return undefined;
  const record: UsageRecord = { ...limits, seen: now.toISOString() };
  const files = usageFiles(home, name);
  writeJsonAtomic(files.latest, record);

  const sample: UsageSample = {
    at: record.seen,
    fiveHour: limits.fiveHour?.used ?? null,
    week: limits.week?.used ?? null,
  };
  let previous: UsageSample | undefined;
  try {
    const line = lastLine(files.history);
    previous = line ? (JSON.parse(line) as UsageSample) : undefined;
  } catch {
    previous = undefined;
  }
  const moved =
    !previous ||
    Math.round(previous.fiveHour ?? -1) !== Math.round(sample.fiveHour ?? -1) ||
    Math.round(previous.week ?? -1) !== Math.round(sample.week ?? -1);
  const due = !previous || now.getTime() - Date.parse(previous.at) >= SAMPLE_EVERY_MS;
  if (moved || due) {
    fs.appendFileSync(files.history, `${JSON.stringify(sample)}\n`);
    if (fs.statSync(files.history).size > HISTORY_MAX_BYTES) {
      const keep = readSamples(files.history).slice(-HISTORY_KEEP_LINES);
      const tmp = `${files.history}.dummie-${process.pid}.tmp`;
      fs.writeFileSync(tmp, keep.map((s) => `${JSON.stringify(s)}\n`).join(""));
      fs.renameSync(tmp, files.history);
    }
  }
  return record;
}

/** The last sample of each hour over the last three days, oldest first. */
export function hourly(samples: UsageSample[], now = new Date()): UsageSample[] {
  const since = now.getTime() - HISTORY_DAYS * 24 * 3600 * 1000;
  const byHour = new Map<number, UsageSample>();
  for (const s of samples) {
    const t = Date.parse(s.at);
    if (!Number.isFinite(t) || t < since || t > now.getTime()) continue;
    byHour.set(Math.floor(t / 3_600_000), s);
  }
  return [...byHour.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s);
}

/** What the app shows for each profile. A window that has reset reads as unknown. */
export function readUsage(home: string, data: ProfilesFile, now = new Date()): UsageView[] {
  return Object.entries(data.profiles).map(([name, profile]) => {
    const files = usageFiles(home, name);
    let latest: UsageRecord | undefined;
    try {
      latest = readJson<UsageRecord>(files.latest);
    } catch {
      latest = undefined;
    }
    const current = (w: UsageWindow | null | undefined) =>
      w && (!w.resets || Date.parse(w.resets) > now.getTime()) ? w : null;
    return {
      profile: name,
      fiveHour: current(latest?.fiveHour),
      week: current(latest?.week),
      seen: latest?.seen ?? null,
      tracking: !!profile.usage,
      history: hourly(readSamples(files.history), now),
    };
  });
}

// ------------------------------------------------------------ the shim

/** A command path that stays the same across updates: `~/.dummie/bin/dummie`. */
export function shimPath(home = storeHome()): string {
  const name = process.platform === "win32" ? "dummie.cmd" : "dummie";
  return path.join(path.dirname(home), "bin", name);
}

/**
 * Point the shim at the dummie that is running now: the app's bundled core, or
 * node with this CLI. Written only when it changed. Returns its path.
 */
export function writeShim(
  home = storeHome(),
  runtime: { exec: string; script?: string } = currentRuntime(),
): string {
  const file = shimPath(home);
  const parts = [runtime.exec, ...(runtime.script ? [runtime.script] : [])];
  const text =
    process.platform === "win32"
      ? `@echo off\r\n${parts.map((p) => `"${p}"`).join(" ")} %*\r\n`
      : `#!/bin/sh\nexec ${parts.map(shQuote).join(" ")} "$@"\n`;
  let old: string | undefined;
  try {
    old = fs.readFileSync(file, "utf8");
  } catch {
    old = undefined;
  }
  if (old !== text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.dummie-${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, { mode: 0o755 });
    fs.renameSync(tmp, file);
  }
  return file;
}

/** How to start the dummie that is running now. */
export function currentRuntime(
  standalone = isStandalone(),
  argv = process.argv,
  execPath = process.execPath,
): { exec: string; script?: string } {
  // A standalone binary runs itself (its argv[1] is a path inside the binary);
  // under node the script is the CLI file
  const script = argv[1];
  return standalone || !script
    ? { exec: execPath }
    : { exec: execPath, script: path.resolve(script) };
}

function shQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** The status line setting that sends a profile's status line through dummie. */
export function bridgeStatusLine(home = storeHome(), original?: unknown): Record<string, unknown> {
  const shim = shimPath(home);
  const command = `${process.platform === "win32" ? `"${shim}"` : shQuote(shim)} claude statusline`;
  const line: Record<string, unknown> = { type: "command", command };
  // Keep the look the user chose for their own status line
  if (isPlainObject(original)) {
    for (const key of ["padding", "refreshInterval"])
      if (key in original) line[key] = original[key];
  }
  return line;
}

export function isBridge(statusLine: unknown): boolean {
  return (
    isPlainObject(statusLine) &&
    typeof statusLine.command === "string" &&
    / claude statusline$/.test(statusLine.command)
  );
}

// ------------------------------------------------------- the status line

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => {
    const r = path.resolve(p).replace(/[\\/]+$/, "");
    return process.platform === "win32" || process.platform === "darwin" ? r.toLowerCase() : r;
  };
  return norm(a) === norm(b);
}

/** The profile Claude Code is running as, from CLAUDE_CONFIG_DIR (none: the default one). */
export function profileFor(
  data: ProfilesFile,
  configDir: string | undefined,
): [string, Profile] | undefined {
  const entries = Object.entries(data.profiles);
  if (!configDir) {
    return (
      entries.find(([, p]) => p.default) ??
      entries.find(([n]) => n === DEFAULT_PROFILE) ??
      undefined
    );
  }
  return entries.find(([, p]) => samePath(p.dir, configDir));
}

/** The status line the profile would show without dummie: the store's, or its own from before. */
export function originalStatusLine(home: string, name: string, profile: Profile): unknown {
  let fromStore: unknown;
  try {
    const base = readJson<Record<string, unknown>>(storePaths(home).settingsBase);
    const override = readJson<Record<string, unknown>>(overridePath(name, home));
    const merged = deepMerge(base ?? {}, override ?? {}) as Record<string, unknown>;
    const sharesSettings = !profile.share?.skip?.includes("settings");
    if (sharesSettings && merged.statusLine !== undefined) fromStore = merged.statusLine;
  } catch {
    fromStore = undefined;
  }
  const line = fromStore ?? profile.usage?.original;
  return isBridge(line) ? undefined : line;
}

function pct(w: UsageWindow | null | undefined): string | undefined {
  return w ? `${Math.round(w.used)}%` : undefined;
}

/** What dummie prints when the profile had no status line of its own. */
export function defaultLine(name: string, record: UsageRecord | undefined): string {
  const parts = [name];
  const five = pct(record?.fiveHour);
  const week = pct(record?.week);
  if (five) parts.push(`5h ${five}`);
  if (week) parts.push(`7d ${week}`);
  return parts.join("  ");
}

/**
 * Run as Claude Code's status line: record the limits, then print the user's own
 * status line (run with the same input) or a short default. Never throws: a broken
 * status line would be worse than a missing number.
 */
export function runStatusline(
  input: string,
  env: NodeJS.ProcessEnv = process.env,
  home = storeHome(),
  now = new Date(),
): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    parsed = undefined;
  }
  let data: ProfilesFile | undefined;
  try {
    // Read directly: loadProfiles may move an old store, and a status line must stay quick
    data = readJson<ProfilesFile>(storePaths(home).profiles);
  } catch {
    data = undefined;
  }
  const found = data?.profiles ? profileFor(data, env.CLAUDE_CONFIG_DIR) : undefined;
  const name =
    found?.[0] ?? path.basename(env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"));

  let record: UsageRecord | undefined;
  if (found) {
    try {
      record = recordUsage(home, name, parsed, now);
      if (!record) record = readJson<UsageRecord>(usageFiles(home, name).latest);
    } catch {
      record = undefined;
    }
  }

  const original = found ? originalStatusLine(home, name, found[1]) : undefined;
  if (isPlainObject(original) && typeof original.command === "string" && original.command) {
    try {
      const res = spawnSync(original.command, {
        shell: true,
        input,
        env,
        encoding: "utf8",
        timeout: ORIGINAL_TIMEOUT_MS,
        windowsHide: true,
      });
      return res.stdout ?? "";
    } catch {
      return "";
    }
  }
  return `${defaultLine(name, record)}\n`;
}
