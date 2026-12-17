/**
 * The protocol between `dummie rpc` and the desktop app: JSON-RPC 2.0, one message
 * per line on stdin and stdout. The app imports these types too, so both sides are
 * checked against one definition. Params are validated by hand in the server.
 */

import type { TreeFormat, TreeNode } from "../types";

/** A client refuses to work with a server whose major version differs from its own. */
export const PROTOCOL_VERSION = "1.0.0";

export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  Internal: -32603,
  /** The client cancelled the request with `$/cancel` before it ran. */
  Cancelled: -32800,
  /** The operation failed; the message says why and is safe to show. */
  Failed: 1,
  StoreLocked: 2,
  StoreReadOnly: 3,
  NotFound: 4,
  NotRestorable: 5,
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ProfileView {
  name: string;
  dir: string;
  default: boolean;
}

export interface ProfileStatusView extends ProfileView {
  exists: boolean;
  loggedIn: boolean;
  /** Changes apply would make, in words. */
  pending: string[];
}

export interface ActionView {
  profile: string;
  summary: string;
}

export interface ApplyView {
  /** With dryRun: what would change. */
  applied: ActionView[];
  failed: { profile: string; summary: string; error: string }[];
  warnings: string[];
  /** Ids of the backups this apply kept. */
  backups: string[];
}

export interface SessionView {
  profile: string;
  id: string;
  file: string;
  cwd?: string;
  branch?: string;
  title: string;
  /** ISO time of the last write. */
  updated: string;
  bytes: number;
  open: boolean;
}

export interface BackupView {
  id: string;
  kind: "apply" | "store" | "safety" | "unknown";
  created?: string;
  profile?: string;
  label?: string;
  changes?: number;
  restorable: boolean;
}

export interface RestoreView {
  id: string;
  kind: "apply" | "store";
  restored: string[];
  removed: string[];
  left: { item: string; reason: string }[];
  /** Id of the backup that keeps what the restore replaced. */
  safety?: string;
}

export interface StoreView {
  /** The store root (`~/.dummie/claude`). */
  root: string;
  /** Something was captured. */
  hasContent: boolean;
  /** Files an older dummie wrote in the old layout; this core ignores them. */
  legacy: string[];
}

export interface TreeView {
  tree: TreeNode;
  /** The tree in the asked format, as the CLI prints it. */
  output: string;
  /** Folders and files in the tree, the root not counted. */
  entries: number;
}

export interface StrucviewParams {
  dir: string;
  /** How many levels to read; "all" reads everything. Default: the config file, else 3. */
  level?: number | "all";
  /** Folder names or paths relative to `dir`, skipped on top of the defaults and the config. */
  skip?: string[];
  gitignore?: boolean;
  dirsOnly?: boolean;
  format?: TreeFormat;
}

/** How one profile stands with one item of the shared setup. */
export type CellState = "shared" | "local" | "differs" | "missing";

export interface SetupItemView {
  /** `agents`, `CLAUDE.md`, `settings`, `skills/<name>`, `mcp/<server>`, `plugins/<id>`. */
  id: string;
  group: string;
  name: string;
  /** What the item is, in a few words. */
  note?: string;
  /** By profile name. */
  cells: Record<string, CellState>;
}

export interface SetupMatrixView {
  items: SetupItemView[];
  /** When the store was last captured, and from which profile. */
  captured: { at: string; from: string } | null;
  /** Plugins of the captured profile that capture left out, and why. */
  skippedPlugins: { id: string; reason: string }[];
}

/** One claude.ai connector of a profile, as `claude mcp list` reports it. */
export interface ConnectorView {
  name: string;
  state: "connected" | "needs-auth" | "failed" | "other";
}

export interface ProfileConnectorsView {
  profile: string;
  /** null when the check could not run for this profile; `error` says why. */
  connectors: ConnectorView[] | null;
  error?: string;
}

/** A label the user gave a profile, and the account it is signed in to (decision 0007). */
export interface ProfileExtraView {
  name: string;
  label?: string;
  account?: string;
}

/** Every method: its params and its result. */
/** One limit window as Claude Code reports it to its status line. */
export interface UsageWindow {
  /** 0 to 100. */
  used: number;
  /** ISO time the window resets; "" when Claude Code did not say. */
  resets: string;
}

export interface UsageView {
  profile: string;
  /** null: unknown, or the window has reset since it was seen. */
  fiveHour: UsageWindow | null;
  week: UsageWindow | null;
  /** ISO time Claude Code last reported these numbers; null if never. */
  seen: string | null;
  /** True when the profile's status line goes through dummie to record usage. */
  tracking: boolean;
  /** Hourly samples of the last three days, oldest first. */
  history: { at: string; fiveHour: number | null; week: number | null }[];
}

export interface Methods {
  "app.hello": {
    params: { client?: string; protocol?: string };
    result: { protocol: string; core: string; standalone: boolean; platform: string };
  };
  /** Start sending `changed` notifications; calling it again changes nothing. */
  "app.watch": { params: Record<string, never>; result: { watching: number } };
  "claude.store": { params: Record<string, never>; result: StoreView };
  "claude.profiles.list": { params: Record<string, never>; result: { profiles: ProfileView[] } };
  "claude.profiles.add": {
    params: { name: string; dir?: string; apply?: boolean };
    result: { profile: ProfileView; apply?: ApplyView };
  };
  "claude.profiles.remove": { params: { name: string }; result: { profile: ProfileView } };
  "claude.profiles.extra": {
    params: Record<string, never>;
    result: { profiles: ProfileExtraView[] };
  };
  /** An empty label removes it. */
  "claude.profiles.label": {
    params: { name: string; label: string };
    result: { profile: ProfileExtraView };
  };
  "claude.status": { params: Record<string, never>; result: { profiles: ProfileStatusView[] } };
  /** The line that points a shell at a profile, as `dummie claude env` prints it. */
  "claude.env": {
    params: { profile: string; shell?: "bash" | "zsh" | "fish" | "pwsh" | "cmd" };
    result: { command: string; shell: string };
  };
  "claude.capture": {
    params: { from?: string };
    result: { copied: string[]; warnings: string[] };
  };
  /** What apply would change; changes nothing. */
  "claude.plan": { params: { profiles?: string[]; plugins?: boolean }; result: ApplyView };
  "claude.apply": { params: { profiles?: string[]; plugins?: boolean }; result: ApplyView };
  "claude.sessions.list": {
    /** `search`: words that must all appear in the first prompt, folder, branch or id. */
    params: {
      profiles?: string[];
      cwd?: string;
      search?: string;
      offset?: number;
      limit?: number;
    };
    result: { sessions: SessionView[]; total: number };
  };
  /** The first few prompts of one conversation; read-only. */
  "claude.sessions.detail": {
    params: { profile: string; id: string };
    result: { id: string; prompts: string[] };
  };
  "claude.backups.list": { params: Record<string, never>; result: { backups: BackupView[] } };
  "claude.backups.restore": { params: { id: string }; result: RestoreView };
  "claude.setup.matrix": { params: Record<string, never>; result: SetupMatrixView };
  /** Share an item or a whole group with a profile, or keep an own copy; apply does the rest. */
  "claude.setup.toggle": {
    params: { profile: string; item: string; share: boolean };
    result: SetupMatrixView;
  };
  /** Each profile's claude.ai connectors; slow, since Claude Code checks each server. */
  "claude.setup.connectors": {
    params: Record<string, never>;
    result: { profiles: ProfileConnectorsView[] };
  };
  "strucview.tree": { params: StrucviewParams; result: TreeView };
  "usage.list": { params: Record<string, never>; result: { usage: UsageView[] } };
  /** Turn usage tracking on or off for a profile; changes its settings.json. */
  "usage.track": {
    params: { profile: string; on: boolean };
    result: { tracking: boolean; settings: string };
  };
  /** Point `~/.dummie/bin/dummie` at this core, so status lines survive updates. */
  "app.installShim": { params: Record<string, never>; result: { path: string } };
}

export type Method = keyof Methods;

/** Notifications the server sends without being asked. */
export interface Notifications {
  /** A progress line from a running operation. */
  log: { message: string; request?: number | string };
  /** Files changed on disk; load the lists of that area again. */
  changed: { area: "store" | "profiles" | "sessions" | "usage" };
}
