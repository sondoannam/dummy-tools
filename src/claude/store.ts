import * as os from "node:os";
import * as path from "node:path";
import { expandHome, loadConfig } from "../config";
import { readJson, writeJsonAtomic } from "./fsutil";

/** Directories shared by linking. `skills` is linked entry by entry (see SKILL_DIR). */
export const SHARED_DIRS = ["agents", "commands", "output-styles", "hooks", "rules"] as const;
/** Skills are linked one by one, so the account-bound `skills/synced/` stays per profile. */
export const SKILL_DIR = "skills";
/** Entries inside `skills/` that belong to the signed-in account and are never shared. */
export const ACCOUNT_SKILL_ENTRIES = new Set(["synced"]);
/** Files shared by managed copy (symlinked files break when editors save atomically). */
export const SHARED_FILES = ["CLAUDE.md", "keybindings.json"] as const;

export interface Profile {
  /** The profile's Claude Code config directory. */
  dir: string;
  /** The profile Claude Code uses without CLAUDE_CONFIG_DIR (`~/.claude`). */
  default?: boolean;
}

export interface ProfilesFile {
  version: 1;
  profiles: Record<string, Profile>;
}

export const DEFAULT_PROFILE = "main";

/** Store root: DUMMIE_CLAUDE_HOME (used by tests), then claude.storeDir in the config file. */
export function storeHome(): string {
  if (process.env.DUMMIE_CLAUDE_HOME) return path.resolve(process.env.DUMMIE_CLAUDE_HOME);
  const configured = loadConfig().claude?.storeDir;
  return configured
    ? path.resolve(expandHome(configured))
    : path.join(os.homedir(), ".dummie", "claude");
}

export function storePaths(home = storeHome()) {
  return {
    home,
    shared: path.join(home, "shared"),
    settingsBase: path.join(home, "settings.base.json"),
    mcp: path.join(home, "mcp.json"),
    plugins: path.join(home, "plugins.json"),
    profiles: path.join(home, "profiles.json"),
    overrides: path.join(home, "profiles"),
    backups: path.join(home, "backups"),
  };
}

export function overridePath(name: string, home = storeHome()): string {
  return path.join(storePaths(home).overrides, name, "settings.override.json");
}

/** Where Claude Code keeps `.claude.json` for a profile. */
export function claudeJsonPath(profile: Profile): string {
  // Without CLAUDE_CONFIG_DIR the file sits in the home directory, not in ~/.claude
  return profile.default
    ? path.join(os.homedir(), ".claude.json")
    : path.join(profile.dir, ".claude.json");
}

/** The environment a profile runs with: CLAUDE_CONFIG_DIR set, or removed for the default. */
export function profileEnv(profile: Profile, base: NodeJS.ProcessEnv = process.env) {
  const env = { ...base };
  if (profile.default) delete env.CLAUDE_CONFIG_DIR;
  else env.CLAUDE_CONFIG_DIR = profile.dir;
  return env;
}

export function validateName(name: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) {
    throw new Error(`Invalid profile name "${name}": use letters, digits, "-" and "_"`);
  }
}

/** Read profiles.json; with none yet, the default profile `main` points at ~/.claude. */
export function loadProfiles(home = storeHome()): ProfilesFile {
  const file = readJson<ProfilesFile>(storePaths(home).profiles);
  if (file?.profiles) return file;
  return {
    version: 1,
    profiles: { [DEFAULT_PROFILE]: { dir: path.join(os.homedir(), ".claude"), default: true } },
  };
}

export function saveProfiles(data: ProfilesFile, home = storeHome()): void {
  writeJsonAtomic(storePaths(home).profiles, data);
}

/** Own keys only, so names like "constructor" are not mistaken for profiles. */
export function hasProfile(data: ProfilesFile, name: string): boolean {
  return Object.hasOwn(data.profiles, name);
}

export function getProfile(data: ProfilesFile, name: string): Profile {
  const profile = hasProfile(data, name) ? data.profiles[name] : undefined;
  if (!profile) {
    const names = Object.keys(data.profiles).join(", ") || "none";
    throw new Error(`Unknown profile "${name}" (profiles: ${names})`);
  }
  return profile;
}

/** Strip the keys from settings that must not travel between profiles. */
export function settingsForBase(settings: Record<string, unknown>): Record<string, unknown> {
  // Plugins are reinstalled through `claude plugin`, which writes these keys itself
  const { enabledPlugins: _p, extraKnownMarketplaces: _m, ...rest } = settings;
  const env = rest.env;
  if (env && typeof env === "object" && !Array.isArray(env) && "CLAUDE_CONFIG_DIR" in env) {
    // A config dir set in one profile's settings must not redirect the others
    const { CLAUDE_CONFIG_DIR: _c, ...otherEnv } = env as Record<string, unknown>;
    if (Object.keys(otherEnv).length > 0) rest.env = otherEnv;
    else delete rest.env;
  }
  return rest;
}

/** Timestamp safe for file names on every OS. */
export function stamp(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, "-");
}
