import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  type ClaudeCli,
  isPortablePlugin,
  type MarketplaceInfo,
  marketplaceSource,
  type PluginInfo,
} from "./cli";
import {
  deepEqual,
  deepMerge,
  isLinkTo,
  isPlainObject,
  linkDir,
  lstatSafe,
  movePath,
  readJson,
  sameFileContent,
  writeJsonAtomic,
} from "./fsutil";
import {
  ACCOUNT_SKILL_ENTRIES,
  claudeJsonPath,
  DEFAULT_PROFILE,
  getProfile,
  hasProfile,
  loadProfiles,
  overridePath,
  type Profile,
  profileEnv,
  SHARED_DIRS,
  SHARED_FILES,
  SKILL_DIR,
  saveProfiles,
  settingsForBase,
  stamp,
  storeHome,
  storePaths,
  validateName,
} from "./store";

/** Marketplaces by name, as `claude plugin marketplace add` sources, and plugin ids. */
export interface PluginsFile {
  marketplaces: Record<string, string>;
  plugins: string[];
}

type Json = Record<string, unknown>;

/** How many snapshots `backups/` keeps; older ones are deleted after each apply. */
const KEEP_BACKUPS = 20;

export interface Context {
  home: string;
  /** The `claude` CLI, or undefined when it is not installed (plugins are skipped). */
  cli?: ClaudeCli;
  log: (line: string) => void;
}

// ---------------------------------------------------------------- capture

export interface CaptureResult {
  copied: string[];
  warnings: string[];
}

/** Copy the shareable parts of a profile into the store. Never reads credentials. */
export function capture(ctx: Context, from = DEFAULT_PROFILE): CaptureResult {
  const store = storePaths(ctx.home);
  const profiles = loadProfiles(ctx.home);
  const profile = getProfile(profiles, from);
  if (!fs.existsSync(profile.dir)) {
    throw new Error(`Profile "${from}" has no config directory at ${profile.dir}`);
  }
  const copied: string[] = [];
  const warnings: string[] = [];

  snapshotStore(ctx.home, "capture");

  const copyDir = (src: string, dst: string, label: string) => {
    if (isLinkTo(src, dst)) return; // already shared from the store
    const st = lstatSafe(src);
    if (!st) return;
    const real = fs.realpathSync(src);
    if (!fs.statSync(real).isDirectory()) return;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(real, dst, { recursive: true, force: true, verbatimSymlinks: true });
    copied.push(label);
  };

  for (const dir of SHARED_DIRS) {
    copyDir(path.join(profile.dir, dir), path.join(store.shared, dir), `${dir}/`);
  }

  const skills = path.join(profile.dir, SKILL_DIR);
  if (lstatSafe(skills) && fs.statSync(skills).isDirectory()) {
    for (const entry of fs.readdirSync(skills)) {
      if (ACCOUNT_SKILL_ENTRIES.has(entry)) continue;
      const src = path.join(skills, entry);
      const dst = path.join(store.shared, SKILL_DIR, entry);
      let isDir: boolean;
      try {
        isDir = fs.statSync(src).isDirectory();
      } catch {
        warnings.push(`Skipped ${SKILL_DIR}/${entry}: broken link`);
        continue;
      }
      if (isDir) copyDir(src, dst, `${SKILL_DIR}/${entry}/`);
      else {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
        copied.push(`${SKILL_DIR}/${entry}`);
      }
    }
  }

  for (const file of SHARED_FILES) {
    const src = path.join(profile.dir, file);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(store.shared, { recursive: true });
    fs.copyFileSync(src, path.join(store.shared, file));
    copied.push(file);
  }

  const settings = readJson<Json>(path.join(profile.dir, "settings.json"));
  if (isPlainObject(settings)) {
    writeJsonAtomic(store.settingsBase, settingsForBase(settings));
    copied.push("settings.json");
  }

  const claudeJson = readJson<Json>(claudeJsonPath(profile));
  if (isPlainObject(claudeJson?.mcpServers)) {
    // Only this key is read; account details in .claude.json are left alone.
    // Servers may carry API keys in env or headers, so the copy is private to the user.
    writeJsonAtomic(store.mcp, { mcpServers: claudeJson.mcpServers }, 0o600);
    copied.push(`MCP servers (${Object.keys(claudeJson.mcpServers).length})`);
  }

  if (ctx.cli) {
    try {
      const plugins = capturePlugins(ctx.cli, profileEnv(profile));
      writeJsonAtomic(store.plugins, plugins);
      copied.push(
        `plugins (${plugins.plugins.length} from ${Object.keys(plugins.marketplaces).length} marketplaces)`,
      );
    } catch (error) {
      warnings.push(`Plugins not captured: ${errorMessage(error)}`);
    }
  } else {
    warnings.push("Plugins not captured: the claude CLI was not found on PATH");
  }

  return { copied, warnings };
}

export function capturePlugins(cli: ClaudeCli, env: NodeJS.ProcessEnv): PluginsFile {
  const marketplaces: Record<string, string> = {};
  for (const m of cli.listMarketplaces(env) as MarketplaceInfo[]) {
    const source = marketplaceSource(m);
    if (source) marketplaces[m.name] = source;
  }
  const plugins = (cli.listPlugins(env) as PluginInfo[])
    .filter(isPortablePlugin)
    .map((p) => p.id)
    .filter((id) => {
      const marketplace = id.slice(id.lastIndexOf("@") + 1);
      return marketplace in marketplaces;
    })
    .sort();
  return { marketplaces, plugins };
}

// ---------------------------------------------------------------- apply

export interface Action {
  profile: string;
  summary: string;
  run: (backupDir: () => string) => void;
}

export interface Plan {
  actions: Action[];
  warnings: string[];
}

export interface PlanOptions {
  /** Check and install plugins (needs the claude CLI). Default true. */
  plugins?: boolean;
}

/** Work out what `apply` would change in one profile, without changing anything. */
export function planProfile(
  ctx: Context,
  name: string,
  profile: Profile,
  options: PlanOptions = {},
): Plan {
  const store = storePaths(ctx.home);
  const actions: Action[] = [];
  const warnings: string[] = [];
  const add = (summary: string, run: Action["run"]) =>
    actions.push({ profile: name, summary, run });
  const rel = (p: string) => path.relative(profile.dir, p) || ".";

  if (!fs.existsSync(profile.dir)) {
    add(`create ${profile.dir}`, () => fs.mkdirSync(profile.dir, { recursive: true }));
  }

  const linkTo = (target: string, source: string, fresh = false) => {
    if (!fresh && isLinkTo(target, source)) return;
    if (!fresh && lstatSafe(target)) {
      add(`replace ${rel(target)} with a link to the store (old copy kept in backup)`, (b) => {
        movePath(target, path.join(b(), rel(target)));
        linkDir(source, target);
      });
    } else {
      add(`link ${rel(target)}`, () => linkDir(source, target));
    }
  };

  const copyTo = (target: string, source: string, fresh = false) => {
    if (!fresh && sameFileContent(target, source)) return;
    const exists = !fresh && !!lstatSafe(target);
    add(`${exists ? "update" : "create"} ${rel(target)}`, (b) => {
      if (exists) movePath(target, path.join(b(), rel(target)));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    });
  };

  for (const dir of SHARED_DIRS) {
    const source = path.join(store.shared, dir);
    if (fs.existsSync(source)) linkTo(path.join(profile.dir, dir), source);
  }

  const storeSkills = path.join(store.shared, SKILL_DIR);
  if (fs.existsSync(storeSkills)) {
    const skills = path.join(profile.dir, SKILL_DIR);
    const st = lstatSafe(skills);
    const replaceFolder = !!st && (st.isSymbolicLink() || !st.isDirectory());
    if (replaceFolder) {
      // skills/ must be a real folder so skills/synced stays with the account
      add(`replace ${SKILL_DIR} with a folder (old one kept in backup)`, (b) => {
        // Resolve first: a relative link no longer points anywhere once it is moved
        let oldTarget: string | undefined;
        try {
          oldTarget = fs.realpathSync(skills);
        } catch {
          oldTarget = undefined; // a broken link has nothing to keep
        }
        movePath(skills, path.join(b(), SKILL_DIR));
        fs.mkdirSync(skills, { recursive: true });
        // Account entries (skills/synced) stay with this profile, not in the backup
        for (const entry of ACCOUNT_SKILL_ENTRIES) {
          const from = oldTarget && path.join(oldTarget, entry);
          if (from && lstatSafe(from)) {
            fs.cpSync(from, path.join(skills, entry), { recursive: true, verbatimSymlinks: true });
          }
        }
      });
    }
    for (const entry of fs.readdirSync(storeSkills).sort()) {
      if (ACCOUNT_SKILL_ENTRIES.has(entry)) continue;
      const source = path.join(storeSkills, entry);
      const target = path.join(skills, entry);
      if (fs.statSync(source).isDirectory()) linkTo(target, source, replaceFolder);
      else copyTo(target, source, replaceFolder);
    }
  }

  for (const file of SHARED_FILES) {
    const source = path.join(store.shared, file);
    if (fs.existsSync(source)) copyTo(path.join(profile.dir, file), source);
  }

  planSettings(ctx, name, profile, add);
  planMcp(ctx, profile, add, warnings);

  if (options.plugins !== false) planPlugins(ctx, profile, add, warnings);

  return { actions, warnings };
}

function planSettings(
  ctx: Context,
  name: string,
  profile: Profile,
  add: (summary: string, run: Action["run"]) => void,
) {
  const base = readJson<Json>(storePaths(ctx.home).settingsBase);
  const override = readJson<Json>(overridePath(name, ctx.home));
  if (!base && !override) return;

  const file = path.join(profile.dir, "settings.json");
  const current = readJson<Json>(file) ?? {};
  const desired = deepMerge(base ?? {}, override ?? {}) as Json;
  // Keys the store does not manage stay as the profile has them
  for (const key of ["enabledPlugins", "extraKnownMarketplaces"]) {
    if (key in current) desired[key] = current[key];
    else delete desired[key];
  }
  const currentEnv = current.env as Json | undefined;
  if (isPlainObject(currentEnv) && "CLAUDE_CONFIG_DIR" in currentEnv) {
    desired.env = {
      ...(isPlainObject(desired.env) ? desired.env : {}),
      CLAUDE_CONFIG_DIR: currentEnv.CLAUDE_CONFIG_DIR,
    };
  }
  if (deepEqual(current, desired)) return;

  const exists = fs.existsSync(file);
  add(`${exists ? "update" : "create"} settings.json`, (b) => {
    if (exists) fs.copyFileSync(file, path.join(ensureDir(b()), "settings.json"));
    writeJsonAtomic(file, desired);
  });
}

function planMcp(
  ctx: Context,
  profile: Profile,
  add: (summary: string, run: Action["run"]) => void,
  warnings: string[],
) {
  const store = readJson<Json>(storePaths(ctx.home).mcp);
  if (!isPlainObject(store?.mcpServers)) return;

  const file = claudeJsonPath(profile);
  let current: Json | undefined;
  try {
    current = readJson<Json>(file);
  } catch (error) {
    warnings.push(`MCP servers skipped: ${errorMessage(error)}`);
    return;
  }
  if (deepEqual(current?.mcpServers ?? {}, store.mcpServers)) return;

  const names = Object.keys(store.mcpServers);
  add(`set MCP servers in ${displayPath(file)} (${names.join(", ") || "none"})`, (b) => {
    // Re-read right before writing: Claude Code writes this file too
    const latest = readJson<Json>(file);
    if (latest) {
      // Keep only what this step replaces: the rest of the file is account data
      const had = Object.hasOwn(latest, "mcpServers");
      writeJsonAtomic(
        path.join(ensureDir(b()), "mcp-servers.json"),
        { file: displayPath(file), hadMcpServers: had, mcpServers: latest.mcpServers ?? null },
        0o600,
      );
    }
    const mode = latest ? fs.statSync(file).mode & 0o777 : 0o600;
    writeJsonAtomic(file, { ...(latest ?? {}), mcpServers: store.mcpServers }, mode);
  });
}

function planPlugins(
  ctx: Context,
  profile: Profile,
  add: (summary: string, run: Action["run"]) => void,
  warnings: string[],
) {
  const wanted = readJson<PluginsFile>(storePaths(ctx.home).plugins);
  if (!wanted || (wanted.plugins.length === 0 && Object.keys(wanted.marketplaces).length === 0)) {
    return;
  }
  const cli = ctx.cli;
  if (!cli) {
    warnings.push("Plugins skipped: the claude CLI was not found on PATH");
    return;
  }
  const env = profileEnv(profile);
  let haveMarkets = new Set<string>();
  let havePlugins = new Set<string>();
  // Listing would make Claude Code create the directory, so a new profile has none yet
  if (fs.existsSync(profile.dir))
    try {
      haveMarkets = new Set(cli.listMarketplaces(env).map((m) => m.name));
      // A project-scope install elsewhere must not stand in for the user-scope one
      havePlugins = new Set(
        cli
          .listPlugins(env)
          .filter((p) => p.scope === "user")
          .map((p) => p.id),
      );
    } catch (error) {
      warnings.push(`Plugins skipped: ${errorMessage(error)}`);
      return;
    }
  for (const [name, source] of Object.entries(wanted.marketplaces)) {
    if (!haveMarkets.has(name)) {
      add(`add plugin marketplace ${name} (${source})`, () => cli.addMarketplace(source, env));
    }
  }
  for (const id of wanted.plugins) {
    if (!havePlugins.has(id)) add(`install plugin ${id}`, () => cli.installPlugin(id, env));
  }
}

export interface ApplyResult {
  applied: Action[];
  /** Actions that threw; run apply again once the cause is fixed. */
  failed: { profile: string; summary: string; error: string }[];
  warnings: string[];
  backups: string[];
}

/** Plan and (unless dryRun) carry out apply for the named profiles. */
export function apply(
  ctx: Context,
  names: string[],
  options: PlanOptions & { dryRun?: boolean } = {},
): ApplyResult {
  const profiles = loadProfiles(ctx.home);
  const store = storePaths(ctx.home);
  if (!fs.existsSync(store.home)) {
    throw new Error("The store is empty: run `dummie claude capture` first");
  }
  const result: ApplyResult = { applied: [], failed: [], warnings: [], backups: [] };
  const runStamp = stamp();

  for (const name of names) {
    const profile = getProfile(profiles, name);
    const plan = planProfile(ctx, name, profile, options);
    result.warnings.push(...plan.warnings.map((w) => `${name}: ${w}`));
    if (options.dryRun) {
      result.applied.push(...plan.actions);
      continue;
    }
    let backup: string | undefined;
    const backupDir = () => {
      if (!backup) {
        backup = ensureDir(path.join(store.backups, `${runStamp}-${name}`));
        result.backups.push(backup);
      }
      return backup;
    };
    for (const action of plan.actions) {
      try {
        action.run(backupDir);
        result.applied.push(action);
      } catch (error) {
        result.failed.push({ profile: name, summary: action.summary, error: errorMessage(error) });
      }
    }
  }
  if (!options.dryRun) pruneBackups(store.backups);
  return result;
}

// ---------------------------------------------------------------- status

export interface ProfileStatus {
  name: string;
  profile: Profile;
  exists: boolean;
  /** Whether a login is present. Checks only that one exists, never its contents. */
  loggedIn: boolean;
  pending: string[];
}

export function status(ctx: Context): ProfileStatus[] {
  const profiles = loadProfiles(ctx.home);
  const storeExists = fs.existsSync(storePaths(ctx.home).home);
  return Object.entries(profiles.profiles).map(([name, profile]) => {
    const exists = fs.existsSync(profile.dir);
    const pending = storeExists
      ? planProfile(ctx, name, profile, { plugins: false }).actions.map((a) => a.summary)
      : [];
    return { name, profile, exists, loggedIn: hasLogin(profile), pending };
  });
}

function hasLogin(profile: Profile): boolean {
  if (fs.existsSync(path.join(profile.dir, ".credentials.json"))) return true;
  try {
    // macOS keeps the token in the Keychain; the account entry shows a login exists
    const claudeJson = readJson<Json>(claudeJsonPath(profile));
    return !!claudeJson && "oauthAccount" in claudeJson;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- profiles

export function addProfile(ctx: Context, name: string, dir?: string): Profile {
  validateName(name);
  const profiles = loadProfiles(ctx.home);
  if (hasProfile(profiles, name)) throw new Error(`Profile "${name}" already exists`);
  const resolved = path.resolve(expandHome(dir ?? path.join(os.homedir(), `.claude-${name}`)));
  for (const [other, p] of Object.entries(profiles.profiles)) {
    if (path.resolve(p.dir) === resolved) {
      throw new Error(`${resolved} already belongs to profile "${other}"`);
    }
  }
  const profile: Profile = { dir: resolved };
  profiles.profiles[name] = profile;
  saveProfiles(profiles, ctx.home);
  return profile;
}

export function removeProfile(ctx: Context, name: string): Profile {
  const profiles = loadProfiles(ctx.home);
  const profile = getProfile(profiles, name);
  if (profile.default) throw new Error(`"${name}" is the default profile (~/.claude) and stays`);
  delete profiles.profiles[name];
  saveProfiles(profiles, ctx.home);
  return profile;
}

// ---------------------------------------------------------------- env / backup

export type Shell = "bash" | "zsh" | "fish" | "pwsh" | "cmd";

export function envCommand(profile: Profile, shell: Shell): string {
  const dir = profile.dir;
  const sq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  switch (shell) {
    case "fish":
      return profile.default ? "set -e CLAUDE_CONFIG_DIR" : `set -gx CLAUDE_CONFIG_DIR ${sq(dir)}`;
    case "pwsh":
      return profile.default
        ? "Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue"
        : `$env:CLAUDE_CONFIG_DIR = '${dir.replace(/'/g, "''")}'`;
    case "cmd":
      return profile.default ? "set CLAUDE_CONFIG_DIR=" : `set "CLAUDE_CONFIG_DIR=${dir}"`;
    default:
      return profile.default ? "unset CLAUDE_CONFIG_DIR" : `export CLAUDE_CONFIG_DIR=${sq(dir)}`;
  }
}

/** Copy the store (without its snapshots) to `out`. */
export function backupStore(ctx: Context, out?: string): string {
  const store = storePaths(ctx.home);
  if (!fs.existsSync(store.home)) throw new Error("The store is empty: nothing to back up");
  const target = path.resolve(
    expandHome(out ?? path.join(path.dirname(store.home), `claude-backup-${stamp()}`)),
  );
  const rel = path.relative(store.home, target);
  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
    throw new Error("The backup must go outside the store");
  }
  if (fs.existsSync(target) && fs.readdirSync(target).length > 0) {
    throw new Error(`${target} already exists and is not empty`);
  }
  fs.cpSync(store.home, target, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (src) => path.resolve(src) !== path.resolve(store.backups),
  });
  return target;
}

// ---------------------------------------------------------------- helpers

function snapshotStore(home: string, label: string) {
  const store = storePaths(home);
  const items = [store.shared, store.settingsBase, store.mcp, store.plugins].filter((p) =>
    fs.existsSync(p),
  );
  if (items.length === 0) return;
  const dir = path.join(store.backups, `${stamp()}-${label}`);
  for (const item of items) {
    fs.cpSync(item, path.join(dir, path.basename(item)), {
      recursive: true,
      verbatimSymlinks: true,
    });
  }
  pruneBackups(store.backups);
}

function pruneBackups(dir: string) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir).sort();
  for (const old of entries.slice(0, Math.max(0, entries.length - KEEP_BACKUPS))) {
    fs.rmSync(path.join(dir, old), { recursive: true, force: true });
  }
}

function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") || p.startsWith("~\\")
    ? path.join(os.homedir(), p.slice(1))
    : p;
}

function displayPath(p: string): string {
  const home = os.homedir();
  return p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export { storeHome };
