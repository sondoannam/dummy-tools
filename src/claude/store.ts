import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { expandHome, loadConfig } from "../config";
import { notice } from "../output";
import { StoreError } from "./errors";
import { linkDir, lstatSafe, movePath, readJson, writeJsonAtomic } from "./fsutil";
import { withLock } from "./lock";

/** Directories shared by linking. `skills` is linked entry by entry (see SKILL_DIR). */
export const SHARED_DIRS = ["agents", "commands", "output-styles", "hooks", "rules"] as const;
/** Skills are linked one by one, so the account-bound `skills/synced/` stays per profile. */
export const SKILL_DIR = "skills";
/** Entries inside `skills/` that belong to the signed-in account and are never shared. */
export const ACCOUNT_SKILL_ENTRIES = new Set(["synced"]);
/** Files shared by managed copy (symlinked files break when editors save atomically). */
export const SHARED_FILES = ["CLAUDE.md", "keybindings.json"] as const;

/** What a profile leaves out of the store; ids as in `share.ts`. */
export interface ShareRule {
  /** Items or whole groups the profile keeps its own copy of. */
  skip?: string[];
  /** Items shared again although their group is in `skip`. */
  include?: string[];
}

export interface Profile {
  /** The profile's Claude Code config directory. */
  dir: string;
  /** The profile Claude Code uses without CLAUDE_CONFIG_DIR (`~/.claude`). */
  default?: boolean;
  /** Parts of the store this profile does not take; absent means all of it. */
  share?: ShareRule;
  /** A name the user gave the profile, shown next to its own name. */
  label?: string;
  /**
   * Present while the profile's status line goes through `dummie claude statusline`
   * to record usage; `original` is the status line it had before, if any.
   */
  usage?: { original?: unknown };
}

export interface ProfilesFile {
  /** Store schema that wrote the file (STORE_SCHEMA); older CLIs wrote 1. */
  version: number;
  profiles: Record<string, Profile>;
}

/**
 * Schema 2 keeps every store file in `<root>/v2/`. CLI 2.x reads and writes only
 * `<root>` itself, where a schema 2 core leaves a `profiles.json` with no profiles,
 * so an old CLI can neither see nor change what this core manages (plan
 * 2026-12-15-desktop-app, core item 3).
 */
export const STORE_SCHEMA = 2;
const SCHEMA_DIR = "v2";
/** Store entries of the schema 1 layout, all directly under the root. */
const LEGACY_ENTRIES = [
  "backups",
  "shared",
  "settings.base.json",
  "mcp.json",
  "plugins.json",
  "profiles",
  // Last: it is what 2.x reads, so it moves only once everything else has
  "profiles.json",
] as const;

export const DEFAULT_PROFILE = "main";

/** Store root: DUMMIE_CLAUDE_HOME (used by tests), then claude.storeDir in the config file. */
export function storeHome(): string {
  if (process.env.DUMMIE_CLAUDE_HOME) return path.resolve(process.env.DUMMIE_CLAUDE_HOME);
  const configured = loadConfig().claude?.storeDir;
  return configured
    ? path.resolve(expandHome(configured))
    : path.join(os.homedir(), ".dummie", "claude");
}

/** Paths of the store whose root is `root` (`~/.dummie/claude`); `home` is the schema 2 folder. */
export function storePaths(root = storeHome()) {
  const home = path.join(root, SCHEMA_DIR);
  return {
    root,
    home,
    /** What CLI 2.x reads; a schema 2 core keeps it with no profiles. */
    legacyProfiles: path.join(root, "profiles.json"),
    shared: path.join(home, "shared"),
    settingsBase: path.join(home, "settings.base.json"),
    mcp: path.join(home, "mcp.json"),
    plugins: path.join(home, "plugins.json"),
    /**
     * Copies of the plugins that came with the captured profile's Claude account, laid
     * out as a local marketplace so other profiles can install them.
     */
    accountPlugins: path.join(home, "account-plugins"),
    /** When the store was last captured, and from which profile. */
    captured: path.join(home, "captured.json"),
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
  migrateStore(home);
  const file = readJson<ProfilesFile>(storePaths(home).profiles);
  if (file?.profiles) return file;
  return {
    version: STORE_SCHEMA,
    profiles: { [DEFAULT_PROFILE]: { dir: path.join(os.homedir(), ".claude"), default: true } },
  };
}

export function saveProfiles(data: ProfilesFile, home = storeHome()): void {
  writeJsonAtomic(storePaths(home).profiles, { ...data, version: STORE_SCHEMA });
}

/**
 * Run a change to the store: hold the lock, move a schema 1 store first, refuse a
 * store written by a newer schema, and keep CLI 2.x pointed at an empty layout.
 */
export function writeStore<T>(root: string, command: string, fn: () => T): T {
  return withLock(root, command, () => {
    migrateStore(root);
    const paths = storePaths(root);
    const version = readJson<Partial<ProfilesFile>>(paths.profiles)?.version;
    if (typeof version === "number" && version > STORE_SCHEMA) {
      throw new StoreError(
        "STORE_READ_ONLY",
        `The store was written by a newer dummie (schema ${version}; this one knows ${STORE_SCHEMA}). ` +
          "It is read-only here: update dummie to change it.",
      );
    }
    try {
      return fn();
    } finally {
      if (fs.existsSync(paths.home)) keepLegacyEmpty(paths);
    }
  });
}

/** Leave CLI 2.x a profiles.json with no profiles, unless it has written its own since. */
function keepLegacyEmpty(paths: ReturnType<typeof storePaths>): void {
  if (!lstatSafe(paths.legacyProfiles)) writeJsonAtomic(paths.legacyProfiles, LEGACY_STUB);
}

const LEGACY_STUB = { version: 1, profiles: {} };

/** True while `root` still has schema 1 files and no schema 2 folder. */
export function needsMigration(root: string): boolean {
  const paths = storePaths(root);
  if (fs.existsSync(paths.home)) return false;
  return LEGACY_ENTRIES.some((entry) => lstatSafe(path.join(root, entry)));
}

/**
 * Move a schema 1 store into `v2/`. The files are moved into `v2.partial/` first and
 * the folder is renamed only when all are there, so an interrupted run resumes.
 * Before the move a copy of the store files goes into `backups/<stamp>-migrate`.
 */
export function migrateStore(root: string): boolean {
  if (!needsMigration(root) && !fs.existsSync(path.join(root, `${SCHEMA_DIR}.partial`))) {
    return false;
  }
  return withLock(root, "migrate", () => {
    const paths = storePaths(root);
    if (fs.existsSync(paths.home)) return false; // another process finished it
    const partial = path.join(root, `${SCHEMA_DIR}.partial`);
    const resuming = fs.existsSync(partial);
    fs.mkdirSync(partial, { recursive: true });
    // Snapshots first, so the copy of this run is not pruned with them
    const legacyBackups = path.join(root, "backups");
    if (lstatSafe(legacyBackups)) movePath(legacyBackups, path.join(partial, "backups"));
    if (!resuming) {
      const snapshot = path.join(partial, "backups", `${stamp()}-migrate`);
      const items: string[] = [];
      for (const entry of ["shared", "settings.base.json", "mcp.json", "plugins.json"]) {
        const from = path.join(root, entry);
        if (!lstatSafe(from)) continue;
        fs.cpSync(from, path.join(snapshot, entry), { recursive: true, verbatimSymlinks: true });
        items.push(entry);
      }
      if (items.length > 0) {
        writeJsonAtomic(path.join(snapshot, "manifest.json"), {
          version: 1,
          kind: "store",
          label: "migrate",
          created: new Date().toISOString(),
          items,
        });
      }
    }
    for (const entry of LEGACY_ENTRIES) {
      const from = path.join(root, entry);
      const to = path.join(partial, entry);
      if (entry === "backups" || !lstatSafe(from) || lstatSafe(to)) continue;
      movePath(from, to);
    }
    const profilesFile = path.join(partial, "profiles.json");
    const profiles = readJson<Partial<ProfilesFile>>(profilesFile);
    if (profiles?.profiles && Object.keys(profiles.profiles).length > 0) {
      writeJsonAtomic(profilesFile, { ...profiles, version: STORE_SCHEMA });
    } else {
      // Nothing registered (or only the empty file left for 2.x): start from the default
      fs.rmSync(profilesFile, { force: true });
    }
    fs.renameSync(partial, paths.home);
    keepLegacyEmpty(paths);
    relinkProfiles(root);
    notice(`Moved the dummie claude store to ${paths.home} (store schema ${STORE_SCHEMA}).`);
    return true;
  });
}

/**
 * Profiles link into `<root>/shared`, which the move took away: point each such link
 * at the same place under `v2/shared`. Links to anywhere else are left alone.
 */
function relinkProfiles(root: string): void {
  const paths = storePaths(root);
  const oldShared = path.join(root, "shared");
  const data = readJson<Partial<ProfilesFile>>(paths.profiles);
  const dirs = Object.values(data?.profiles ?? {}).map((p) => p.dir);
  if (!dirs.some((d) => path.resolve(d) === path.join(os.homedir(), ".claude"))) {
    dirs.push(path.join(os.homedir(), ".claude")); // the default profile, when not listed
  }
  for (const dir of dirs) {
    const candidates = SHARED_DIRS.map((d) => path.join(dir, d));
    try {
      for (const entry of fs.readdirSync(path.join(dir, SKILL_DIR))) {
        candidates.push(path.join(dir, SKILL_DIR, entry));
      }
    } catch {
      // no skills folder
    }
    for (const link of candidates) {
      if (!lstatSafe(link)?.isSymbolicLink()) continue;
      const target = path.resolve(path.dirname(link), fs.readlinkSync(link));
      const rel = path.relative(oldShared, target);
      if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) continue;
      try {
        fs.unlinkSync(link);
      } catch {
        fs.rmdirSync(link); // a junction on Windows
      }
      linkDir(path.join(paths.shared, rel), link);
    }
  }
}

/**
 * Store files that an older dummie wrote under the root after the move. A schema 2
 * core never reads them; they are listed so the user can update that CLI.
 */
export function legacyLeftovers(root: string): string[] {
  const paths = storePaths(root);
  if (!fs.existsSync(paths.home)) return [];
  const found: string[] = [];
  for (const entry of LEGACY_ENTRIES) {
    const p = path.join(root, entry);
    if (!lstatSafe(p)) continue;
    if (entry === "profiles.json") {
      const data = readJson<Partial<ProfilesFile>>(p);
      const names = data?.profiles ? Object.keys(data.profiles) : [];
      if (names.length === 0) continue; // the empty file this core keeps there
    }
    found.push(entry);
  }
  return found;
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
