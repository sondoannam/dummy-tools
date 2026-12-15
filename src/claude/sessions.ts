import * as fs from "node:fs";
import * as path from "node:path";
import { StoreError } from "./errors";
import { getProfile, type ProfilesFile } from "./store";

/**
 * Conversations saved by Claude Code, found across profiles.
 *
 * Claude Code keeps each conversation as `<config>/projects/<project>/<id>.jsonl`,
 * where `<project>` is the working directory with every character that is not a
 * letter or digit replaced by `-`. This module only reads the first part of those
 * files to list them (decision 0005). Continuing one is left to Claude Code itself:
 * `claude --resume <file> --fork-session` copies the conversation into the profile
 * it runs in, so the original is never written by two accounts.
 */

export interface SessionInfo {
  /** Profile the conversation was saved in. */
  profile: string;
  id: string;
  /** Absolute path of the transcript. */
  file: string;
  /** Working directory recorded in the transcript, when there is one. */
  cwd?: string;
  branch?: string;
  /** The first prompt typed in the conversation, on one line. */
  title: string;
  updated: Date;
  bytes: number;
  /** A Claude Code process of that profile has it open right now (best effort). */
  open: boolean;
}

const SESSION_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl$/i;
/** Claude Code shortens project names longer than this and appends a hash. */
const MAX_PROJECT_NAME = 200;
/** How much of a transcript is read to find its id, folder and first prompt. */
const HEAD_BYTES = 256 * 1024;
/** Transcripts smaller than this hold no conversation (a started-and-quit session). */
const MIN_BYTES = 200;

/** The folder name Claude Code uses under `projects/` for a working directory. */
export function projectDirName(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, "-");
}

function projectMatches(dirName: string, cwd: string): boolean {
  const name = projectDirName(cwd);
  if (dirName === name) return true;
  // Long names are cut to 200 characters plus a hash of the full path
  return name.length > MAX_PROJECT_NAME && dirName.startsWith(name.slice(0, MAX_PROJECT_NAME));
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => {
    const resolved = path.resolve(p).replace(/[\\/]+$/, "");
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return norm(a) === norm(b);
}

/** Every spelling of a directory: as given and with links resolved (macOS /tmp is /private/tmp). */
function cwdVariants(cwd: string): string[] {
  const out = [path.resolve(cwd)];
  try {
    const real = fs.realpathSync(cwd);
    if (!out.includes(real)) out.push(real);
  } catch {
    // a directory that is gone still has its recorded name
  }
  return out;
}

/** Markup Claude Code adds to user entries itself: slash commands, their output, injected context. */
const INJECTED_MARKUP =
  /<(local-command-caveat|command-name|command-message|command-args|local-command-stdout|local-command-stderr|bash-input|bash-stdout|bash-stderr|system-reminder|user-prompt-submit-hook)>[\s\S]*?<\/\1>/gi;

/** The text a person typed in a user entry, or "" for tool results and meta entries. */
function typedText(entry: Record<string, unknown>): string {
  if (entry.type !== "user" || entry.isMeta === true) return "";
  const message = entry.message as { content?: unknown } | undefined;
  const content = message?.content;
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .filter((b) => b && typeof b === "object" && (b as { type?: string }).type === "text")
      .map((b) => String((b as { text?: unknown }).text ?? ""))
      .join(" ");
  }
  // What is left after Claude Code's own markup was typed, tags and all
  return text.replace(INJECTED_MARKUP, "").trim();
}

function oneLine(text: string, max = 72): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

interface Head {
  id?: string;
  cwd?: string;
  branch?: string;
  title?: string;
}

/** The parsed entries in the first HEAD_BYTES of a transcript; a cut last line is dropped. */
function headEntries(file: string): Record<string, unknown>[] {
  let text: string;
  let read: number;
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    read = fs.readSync(fd, buf, 0, HEAD_BYTES, 0);
    text = buf.subarray(0, read).toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
  const lines = text.split("\n");
  // The last line may be cut off by the read, unless the whole file fit
  if (read === HEAD_BYTES) lines.pop();
  const out: Record<string, unknown>[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === "object") out.push(entry);
    } catch {
      // not a JSON line
    }
  }
  return out;
}

/** Read the start of a transcript for its id, working directory, branch and first prompt. */
export function readHead(file: string): Head {
  const head: Head = {};
  for (const entry of headEntries(file)) {
    if (!head.id && typeof entry.sessionId === "string") head.id = entry.sessionId;
    if (!head.cwd && typeof entry.cwd === "string") head.cwd = entry.cwd;
    if (!head.branch && typeof entry.gitBranch === "string" && entry.gitBranch) {
      head.branch = entry.gitBranch;
    }
    if (!head.title) {
      const typed = typedText(entry);
      if (typed) head.title = oneLine(typed);
    }
    if (head.id && head.cwd && head.title) break;
  }
  return head;
}

/** Ids of the conversations a profile's running Claude Code processes have open. */
export function openSessionIds(configDir: string): Set<string> {
  const ids = new Set<string>();
  let names: string[];
  try {
    names = fs.readdirSync(path.join(configDir, "sessions"));
  } catch {
    return ids;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(path.join(configDir, "sessions", name), "utf8"));
      if (typeof rec?.sessionId === "string" && isAlive(rec.pid)) ids.add(rec.sessionId);
    } catch {
      // a record being written or left by a crash says nothing either way
    }
  }
  return ids;
}

function isAlive(pid: unknown): boolean {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export interface ListOptions {
  /** Only conversations started in this directory. Omit for all directories. */
  cwd?: string;
  /** Only conversations whose first prompt, folder, branch or id contains these words. */
  search?: string;
}

function matchesSearch(s: SessionInfo, words: string[]): boolean {
  const hay = `${s.title} ${s.cwd ?? ""} ${s.branch ?? ""} ${s.id}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Saved conversations of the named profiles, newest first. */
export function listSessions(
  data: ProfilesFile,
  names: string[],
  options: ListOptions = {},
): SessionInfo[] {
  const out: SessionInfo[] = [];
  const wanted = options.cwd ? cwdVariants(options.cwd) : undefined;
  for (const name of names) {
    const profile = getProfile(data, name);
    const projects = path.join(profile.dir, "projects");
    let dirs: fs.Dirent[];
    try {
      dirs = fs.readdirSync(projects, { withFileTypes: true });
    } catch {
      continue;
    }
    const open = openSessionIds(profile.dir);
    for (const dir of dirs) {
      if (!dir.isDirectory()) continue;
      if (wanted && !wanted.some((c) => projectMatches(dir.name, c))) continue;
      const folder = path.join(projects, dir.name);
      let files: string[];
      try {
        files = fs.readdirSync(folder).filter((f) => SESSION_FILE.test(f));
      } catch {
        continue;
      }
      for (const f of files) {
        const file = path.join(folder, f);
        try {
          const stat = fs.statSync(file);
          if (!stat.isFile() || stat.size < MIN_BYTES) continue;
          const head = readHead(file);
          if (!head.title) continue; // nothing was ever typed
          // Different directories can share a folder name (a/b and a-b): check the record
          if (wanted && head.cwd && !wanted.some((c) => samePath(c, head.cwd as string))) continue;
          const id = head.id ?? f.replace(/\.jsonl$/i, "");
          out.push({
            profile: name,
            id,
            file,
            cwd: head.cwd,
            branch: head.branch,
            title: head.title,
            updated: stat.mtime,
            bytes: stat.size,
            open: open.has(id),
          });
        } catch {
          // unreadable transcript: leave it out of the list
        }
      }
    }
  }
  const words = (options.search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? out.filter((s) => matchesSearch(s, words)) : out;
  return found.sort((a, b) => b.updated.getTime() - a.updated.getTime());
}

/** How many prompts `sessionDetail` returns at most. */
const DETAIL_PROMPTS = 5;

export interface SessionDetail {
  id: string;
  /** The first prompts typed in the conversation, in order, each on one line. */
  prompts: string[];
}

/**
 * The first prompts of one conversation, read from the start of its transcript.
 * Like the list, it only reads; tool output and Claude's replies are skipped.
 */
export function sessionDetail(data: ProfilesFile, name: string, id: string): SessionDetail {
  const profile = getProfile(data, name);
  const missing = () => new StoreError("NOT_FOUND", `No conversation ${id} in profile "${name}"`);
  // The id names the file; anything else could point outside projects/
  if (!SESSION_FILE.test(`${id}.jsonl`)) throw missing();
  const projects = path.join(profile.dir, "projects");
  let dirs: string[];
  try {
    dirs = fs.readdirSync(projects);
  } catch {
    throw missing();
  }
  const file = dirs.map((d) => path.join(projects, d, `${id}.jsonl`)).find((f) => fs.existsSync(f));
  if (!file) throw missing();
  const prompts: string[] = [];
  for (const entry of headEntries(file)) {
    const typed = typedText(entry);
    if (typed) prompts.push(oneLine(typed, 240));
    if (prompts.length === DETAIL_PROMPTS) break;
  }
  return { id, prompts };
}

/** Pick a conversation by id or id prefix. */
export function findSession(list: SessionInfo[], query: string): SessionInfo {
  const q = query.toLowerCase();
  const exact = list.filter((s) => s.id.toLowerCase() === q);
  const matches = exact.length > 0 ? exact : list.filter((s) => s.id.toLowerCase().startsWith(q));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw new Error(`No saved conversation matches "${query}"`);
  const ids = matches.map((s) => `${s.profile}:${s.id}`).join(", ");
  throw new Error(`"${query}" matches more than one conversation (${ids}); give more of the id`);
}

export interface ContinuePlan {
  session: SessionInfo;
  /** Arguments for `claude`. */
  args: string[];
  /** Directory to start Claude Code in. */
  cwd: string;
}

export interface ContinueOptions {
  /** Profile to take the conversation from; default: every other profile. */
  from?: string;
  /** Conversation id or prefix; default: the newest one for `cwd`. */
  session?: string;
  /** Current directory. */
  cwd: string;
  /** Arguments after `--`, passed on to claude. */
  extra?: string[];
}

/**
 * Work out how to continue a conversation from another profile in `target`.
 * Claude Code copies it (`--fork-session`), so the original stays untouched and
 * two accounts never append to one transcript.
 */
export function planContinue(
  data: ProfilesFile,
  target: string,
  options: ContinueOptions,
): ContinuePlan {
  getProfile(data, target);
  if (options.from !== undefined) {
    getProfile(data, options.from);
    if (options.from === target) {
      throw new Error(
        `"${target}" is both the source and the target: use \`dummie claude run ${target} -- --resume\``,
      );
    }
  }
  const sources = options.from
    ? [options.from]
    : Object.keys(data.profiles).filter((n) => n !== target);
  if (sources.length === 0) {
    throw new Error("There is no other profile to continue from: add one with `dummie claude add`");
  }

  let session: SessionInfo;
  if (options.session) {
    // An id is unique on its own, so look in every directory
    session = findSession(listSessions(data, sources), options.session);
  } else {
    const here = listSessions(data, sources, { cwd: options.cwd });
    if (here.length === 0) {
      throw new Error(
        `No saved conversation for ${options.cwd} in ${sources.join(", ")}. ` +
          "List others with `dummie claude sessions --all`, then pass an id.",
      );
    }
    session = here[0];
  }

  const recorded = session.cwd;
  const cwd = recorded && isDirectory(recorded) ? recorded : options.cwd;
  return {
    session,
    args: ["--resume", session.file, "--fork-session", ...(options.extra ?? [])],
    cwd,
  };
}

function isDirectory(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** "5m ago", "3h ago", "2d ago". */
export function ago(date: Date, now = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
