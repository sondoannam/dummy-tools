import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { expandHome } from "../config";
import {
  type ClaudeCli,
  isPortablePlugin,
  type MarketplaceInfo,
  marketplaceSource,
  type PluginInfo,
} from "./cli";
import { StoreError } from "./errors";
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
import { changeRule, isShared, knownItem } from "./share";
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
  writeStore,
} from "./store";
import { bridgeStatusLine, isBridge, writeShim } from "./usage";

/** Marketplaces by name, as `claude plugin marketplace add` sources, and plugin ids. */
export interface PluginsFile {
  marketplaces: Record<string, string>;
  plugins: string[];
  /** Plugins of the captured profile that are not shared, and why. */
  skipped?: { id: string; reason: string }[];
}

/** The local marketplace that holds copies of a Claude account's plugins. */
export const ACCOUNT_MARKETPLACE = "dummie-account";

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
  return writeStore(ctx.home, "capture", () => captureLocked(ctx, from));
}

function captureLocked(ctx: Context, from: string): CaptureResult {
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
    const base = settingsForBase(settings);
    // The usage bridge belongs to this profile; the store keeps the status line it wraps
    if (isBridge(base.statusLine)) {
      if (profile.usage?.original !== undefined) base.statusLine = profile.usage.original;
      else delete base.statusLine;
    }
    writeJsonAtomic(store.settingsBase, base);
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
      const plugins = capturePlugins(ctx.cli, profileEnv(profile), store.accountPlugins);
      writeJsonAtomic(store.plugins, plugins);
      const fromAccount = plugins.plugins.filter((id) =>
        id.endsWith(`@${ACCOUNT_MARKETPLACE}`),
      ).length;
      copied.push(
        `plugins (${plugins.plugins.length} from ${Object.keys(plugins.marketplaces).length} marketplaces${fromAccount ? `, ${fromAccount} from the Claude account` : ""})`,
      );
    } catch (error) {
      warnings.push(`Plugins not captured: ${errorMessage(error)}`);
    }
  } else {
    warnings.push("Plugins not captured: the claude CLI was not found on PATH");
  }

  writeJsonAtomic(store.captured, { at: new Date().toISOString(), from });
  return { copied, warnings };
}

/**
 * The plugins a profile can share. Installed plugins come back as `name@marketplace`
 * with where their marketplace comes from. Plugins that came with the Claude account
 * (claude.ai) cannot be installed by name in another account, so with `accountDir`
 * their files are copied there as a local marketplace and shared from it. Everything
 * else is listed in `skipped` with the reason.
 */
export function capturePlugins(
  cli: ClaudeCli,
  env: NodeJS.ProcessEnv,
  accountDir?: string,
): PluginsFile {
  const marketplaces: Record<string, string> = {};
  for (const m of cli.listMarketplaces(env) as MarketplaceInfo[]) {
    const source = marketplaceSource(m);
    if (source) marketplaces[m.name] = source;
  }
  const plugins: string[] = [];
  const skipped: { id: string; reason: string }[] = [];
  const account: PluginInfo[] = [];
  for (const p of cli.listPlugins(env) as PluginInfo[]) {
    const marketplace = p.id.slice(p.id.lastIndexOf("@") + 1);
    if (p.scope === "synced") {
      if (p.enabled) account.push(p);
      else skipped.push({ id: p.id, reason: "turned off in this profile" });
    } else if (!p.enabled) skipped.push({ id: p.id, reason: "turned off in this profile" });
    else if (p.scope !== "user") {
      skipped.push({ id: p.id, reason: `installed for one project only (${p.scope} scope)` });
    } else if (!isPortablePlugin(p)) {
      skipped.push({ id: p.id, reason: "not installed from a marketplace" });
    } else if (!(marketplace in marketplaces)) {
      skipped.push({
        id: p.id,
        reason: `its marketplace ${marketplace} has no source to add elsewhere`,
      });
    } else plugins.push(p.id);
  }
  if (accountDir) {
    const copied = copyAccountPlugins(account, accountDir, skipped);
    if (copied.length > 0) {
      marketplaces[ACCOUNT_MARKETPLACE] = accountDir;
      plugins.push(...copied.map((name) => `${name}@${ACCOUNT_MARKETPLACE}`));
    }
  } else {
    for (const p of account) skipped.push({ id: p.id, reason: "comes with the Claude account" });
  }
  plugins.sort();
  skipped.sort((a, b) => a.id.localeCompare(b.id));
  return skipped.length > 0 ? { marketplaces, plugins, skipped } : { marketplaces, plugins };
}

/** A plugin name Claude Code accepts, and safe as a folder name. */
const PLUGIN_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

/**
 * Copy the account's plugins into `dir` as a marketplace Claude Code can add from a
 * folder. The folder is rebuilt each time, so it holds what the account has now.
 */
function copyAccountPlugins(
  account: PluginInfo[],
  dir: string,
  skipped: { id: string; reason: string }[],
): string[] {
  const staging = `${dir}.partial`;
  fs.rmSync(staging, { recursive: true, force: true });
  const entries: Json[] = [];
  const names: string[] = [];
  for (const p of account) {
    const name = p.id.slice(0, p.id.lastIndexOf("@"));
    const from = p.installPath;
    if (!PLUGIN_NAME.test(name) || names.includes(name)) {
      skipped.push({ id: p.id, reason: "its name cannot be used as a folder" });
      continue;
    }
    if (!from || !fs.existsSync(from) || !fs.statSync(from).isDirectory()) {
      skipped.push({ id: p.id, reason: "its files are not on this computer yet" });
      continue;
    }
    fs.cpSync(fs.realpathSync(from), path.join(staging, "plugins", name), {
      recursive: true,
      verbatimSymlinks: true,
    });
    let manifest: Json | undefined;
    try {
      manifest = readJson<Json>(path.join(from, ".claude-plugin", "plugin.json"));
    } catch {
      // A broken manifest: the marketplace entry describes the plugin instead
    }
    const entry: Json = { name, source: `./plugins/${name}` };
    if (typeof manifest?.description === "string") entry.description = manifest.description;
    if (p.version && p.version !== "unknown") entry.version = p.version;
    // Without its own plugin.json, the marketplace entry describes the plugin
    if (!manifest) entry.strict = false;
    entries.push(entry);
    names.push(name);
  }
  // Profiles load these plugins in place from this folder, since the marketplace
  // is a local one. So a plugin that was copied before stays, files and entry,
  // even when this capture no longer has it: removing it would break the
  // profiles that installed it. Only the plugins captured now are shared anew.
  const before = readMarketplacePlugins(dir);
  for (const old of before) {
    const name = typeof old.name === "string" ? old.name : "";
    if (!PLUGIN_NAME.test(name) || names.includes(name)) continue;
    const kept = path.join(dir, "plugins", name);
    if (!fs.existsSync(kept)) continue;
    fs.cpSync(kept, path.join(staging, "plugins", name), {
      recursive: true,
      verbatimSymlinks: true,
    });
    entries.push(old);
  }
  if (entries.length === 0) {
    fs.rmSync(staging, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
    return [];
  }
  writeJsonAtomic(path.join(staging, ".claude-plugin", "marketplace.json"), {
    name: ACCOUNT_MARKETPLACE,
    owner: { name: "dummie" },
    description: "Copies of the plugins of a Claude account, shared by dummie",
    plugins: entries,
  });
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(staging, dir);
  return names;
}

/** The plugin entries of the account marketplace in `dir`, or none. */
function readMarketplacePlugins(dir: string): Json[] {
  try {
    const m = readJson<Json>(path.join(dir, ".claude-plugin", "marketplace.json"));
    return Array.isArray(m?.plugins)
      ? (m.plugins as unknown[]).filter((p): p is Json => isPlainObject(p))
      : [];
  } catch {
    return [];
  }
}

/**
 * Names of the plugins that came with a profile's Claude account, read from its
 * folder so no CLI is needed. A profile that has one needs no copy of it.
 */
export function accountPluginNames(profileDir: string): Set<string> {
  const names = new Set<string>();
  const root = path.join(profileDir, "plugins", "synced");
  let accounts: string[];
  try {
    accounts = fs.readdirSync(root);
  } catch {
    return names;
  }
  for (const account of accounts) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, account), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      let manifest: Json | undefined;
      try {
        manifest = readJson<Json>(
          path.join(root, account, e.name, ".claude-plugin", "plugin.json"),
        );
      } catch {
        // A half-written or broken manifest: fall back to the folder's name.
      }
      names.add(typeof manifest?.name === "string" ? manifest.name : e.name);
    }
  }
  return names;
}

// ---------------------------------------------------------------- apply

export interface Action {
  profile: string;
  summary: string;
  run: (io: ActionIO) => void;
}

/** What an action may use while it runs. */
export interface ActionIO {
  /** The backup folder of this apply, created on first use. */
  backup: () => string;
  /** Note a change in the apply's manifest, so `restoreBackup` can undo it. */
  record: (entry: ManifestEntry) => void;
}

/**
 * One change an apply made. A path entry without `backup` was created where nothing
 * stood; one with `backup` replaced what is now kept at that path inside the backup.
 */
export type ManifestEntry =
  | {
      op: "path";
      path: string;
      kind: "link" | "file" | "dir";
      /** For a link: what it points at. */
      target?: string;
      /** For a file: SHA-256 of the content written. */
      sha256?: string;
      backup?: string;
    }
  | { op: "mcp"; path: string; backup?: string }
  | { op: "marketplace"; name: string }
  | { op: "plugin"; id: string };

export interface ApplyManifest {
  version: 1;
  kind: "apply";
  profile: string;
  dir: string;
  created: string;
  entries: ManifestEntry[];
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
    add(`create ${profile.dir}`, (io) => {
      fs.mkdirSync(profile.dir, { recursive: true });
      io.record({ op: "path", path: profile.dir, kind: "dir" });
    });
  }

  const linkTo = (target: string, source: string, fresh = false) => {
    if (!fresh && isLinkTo(target, source)) return;
    const link = { op: "path", path: target, kind: "link", target: source } as const;
    if (!fresh && lstatSafe(target)) {
      add(`replace ${rel(target)} with a link to the store (old copy kept in backup)`, (io) => {
        movePath(target, path.join(io.backup(), rel(target)));
        // Recorded before linking: if linking fails, restore still brings the old copy back
        io.record({ ...link, backup: rel(target) });
        linkDir(source, target);
      });
    } else {
      add(`link ${rel(target)}`, (io) => {
        const parents = missingParents(target);
        linkDir(source, target);
        recordDirs(io, parents);
        io.record(link);
      });
    }
  };

  const copyTo = (target: string, source: string, fresh = false) => {
    if (!fresh && sameFileContent(target, source)) return;
    const exists = !fresh && !!lstatSafe(target);
    add(`${exists ? "update" : "create"} ${rel(target)}`, (io) => {
      const backup = exists ? rel(target) : undefined;
      if (backup) movePath(target, path.join(io.backup(), backup));
      const parents = missingParents(target);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
      recordDirs(io, parents);
      io.record({ op: "path", path: target, kind: "file", sha256: fileSha(target), backup });
    });
  };

  // An item the profile stops sharing keeps what the store had, as its own copy
  const ownCopy = (target: string, source: string) => {
    if (!isLinkTo(target, source)) return;
    add(`keep ${rel(target)} as an own copy (the link is kept in backup)`, (io) => {
      movePath(target, path.join(io.backup(), rel(target)));
      io.record({ op: "path", path: target, kind: "dir", backup: rel(target) });
      fs.cpSync(source, target, { recursive: true, verbatimSymlinks: true });
    });
  };
  const shares = (id: string) => isShared(profile.share, id);

  for (const dir of SHARED_DIRS) {
    const source = path.join(store.shared, dir);
    if (!fs.existsSync(source)) continue;
    if (shares(dir)) linkTo(path.join(profile.dir, dir), source);
    else ownCopy(path.join(profile.dir, dir), source);
  }

  const storeSkills = path.join(store.shared, SKILL_DIR);
  if (fs.existsSync(storeSkills)) {
    const skills = path.join(profile.dir, SKILL_DIR);
    const st = lstatSafe(skills);
    const replaceFolder = !!st && (st.isSymbolicLink() || !st.isDirectory());
    if (replaceFolder) {
      // skills/ must be a real folder so skills/synced stays with the account
      add(`replace ${SKILL_DIR} with a folder (old one kept in backup)`, (io) => {
        // Resolve first: a relative link no longer points anywhere once it is moved
        let oldTarget: string | undefined;
        try {
          oldTarget = fs.realpathSync(skills);
        } catch {
          oldTarget = undefined; // a broken link has nothing to keep
        }
        movePath(skills, path.join(io.backup(), SKILL_DIR));
        io.record({ op: "path", path: skills, kind: "dir", backup: SKILL_DIR });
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
      const isDir = fs.statSync(source).isDirectory();
      if (!shares(`${SKILL_DIR}/${entry}`)) {
        // Inside a folder that is still one link, there is no entry of its own to keep
        if (isDir && !replaceFolder) ownCopy(target, source);
      } else if (isDir) linkTo(target, source, replaceFolder);
      else copyTo(target, source, replaceFolder);
    }
  }

  for (const file of SHARED_FILES) {
    const source = path.join(store.shared, file);
    if (fs.existsSync(source) && shares(file)) copyTo(path.join(profile.dir, file), source);
  }

  if (shares("settings")) planSettings(ctx, name, profile, add);
  planMcp(ctx, profile, add, warnings);

  if (options.plugins !== false) planPlugins(ctx, profile, add, warnings);

  return { actions, warnings };
}

/** The settings.json the store wants for a profile, next to what it has now. */
export function desiredSettings(
  ctx: Context,
  name: string,
  profile: Profile,
): { file: string; current: Json; desired: Json } | undefined {
  const base = readJson<Json>(storePaths(ctx.home).settingsBase);
  const override = readJson<Json>(overridePath(name, ctx.home));
  if (!base && !override) return undefined;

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
  if (profile.usage) {
    // The shared status line still shows: the bridge runs it after recording usage
    const wrapped = desired.statusLine ?? profile.usage.original;
    desired.statusLine = bridgeStatusLine(ctx.home, isBridge(wrapped) ? undefined : wrapped);
  }
  return { file, current, desired };
}

function planSettings(
  ctx: Context,
  name: string,
  profile: Profile,
  add: (summary: string, run: Action["run"]) => void,
) {
  const want = desiredSettings(ctx, name, profile);
  if (!want) return;
  const { file, current, desired } = want;
  if (deepEqual(current, desired)) return;

  const exists = fs.existsSync(file);
  add(`${exists ? "update" : "create"} settings.json`, (io) => {
    if (exists) fs.copyFileSync(file, path.join(ensureDir(io.backup()), "settings.json"));
    writeJsonAtomic(file, desired);
    io.record({
      op: "path",
      path: file,
      kind: "file",
      sha256: fileSha(file),
      backup: exists ? "settings.json" : undefined,
    });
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
  const servers = mcpFor(profile, store.mcpServers, current?.mcpServers);
  if (deepEqual(current?.mcpServers ?? {}, servers)) return;

  const names = Object.keys(servers);
  add(`set MCP servers in ${displayPath(file)} (${names.join(", ") || "none"})`, (io) => {
    // Re-read right before writing: Claude Code writes this file too
    const latest = readJson<Json>(file);
    if (latest) {
      // Keep only what this step replaces: the rest of the file is account data
      const had = Object.hasOwn(latest, "mcpServers");
      writeJsonAtomic(
        path.join(ensureDir(io.backup()), "mcp-servers.json"),
        { file: displayPath(file), hadMcpServers: had, mcpServers: latest.mcpServers ?? null },
        0o600,
      );
    }
    const mode = latest ? fs.statSync(file).mode & 0o777 : 0o600;
    const next = mcpFor(profile, store.mcpServers as Json, latest?.mcpServers);
    writeJsonAtomic(file, { ...(latest ?? {}), mcpServers: next }, mode);
    io.record({ op: "mcp", path: file, backup: latest ? "mcp-servers.json" : undefined });
  });
}

/**
 * The MCP servers a profile should have: the store's, except the ones it does not
 * share, which stay as the profile has them (or absent).
 */
function mcpFor(profile: Profile, store: Json, current: unknown): Json {
  const own = isPlainObject(current) ? current : {};
  const out: Json = {};
  for (const [name, value] of Object.entries(store)) {
    if (isShared(profile.share, `mcp/${name}`)) out[name] = value;
  }
  for (const [name, value] of Object.entries(own)) {
    if (!isShared(profile.share, `mcp/${name}`)) out[name] = value;
  }
  return out;
}

function planPlugins(
  ctx: Context,
  profile: Profile,
  add: (summary: string, run: Action["run"]) => void,
  warnings: string[],
) {
  const stored = readJson<PluginsFile>(storePaths(ctx.home).plugins);
  if (!stored) return;
  const plugins = stored.plugins.filter((id) => isShared(profile.share, `plugins/${id}`));
  // A marketplace comes along when a shared plugin needs it, or when no plugin names it
  const named = new Set(stored.plugins.map((id) => id.slice(id.lastIndexOf("@") + 1)));
  const needed = new Set(plugins.map((id) => id.slice(id.lastIndexOf("@") + 1)));
  const marketplaces = Object.fromEntries(
    Object.entries(stored.marketplaces).filter(
      ([m]) => needed.has(m) || (!named.has(m) && isShared(profile.share, "plugins")),
    ),
  );
  const wanted: PluginsFile = { marketplaces, plugins };
  if (wanted.plugins.length === 0 && Object.keys(wanted.marketplaces).length === 0) return;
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
      const listed = cli.listPlugins(env);
      havePlugins = new Set(listed.filter((p) => p.scope === "user").map((p) => p.id));
      // A plugin this profile's own account already brings needs no copy
      for (const p of listed) {
        if (p.scope === "synced") {
          havePlugins.add(`${p.id.slice(0, p.id.lastIndexOf("@"))}@${ACCOUNT_MARKETPLACE}`);
        }
      }
    } catch (error) {
      warnings.push(`Plugins skipped: ${errorMessage(error)}`);
      return;
    }
  const toInstall = wanted.plugins.filter((id) => !havePlugins.has(id));
  for (const [name, source] of Object.entries(wanted.marketplaces)) {
    // The account copies are added only where some of them get installed
    if (
      name === ACCOUNT_MARKETPLACE &&
      !toInstall.some((id) => id.endsWith(`@${ACCOUNT_MARKETPLACE}`))
    ) {
      continue;
    }
    if (!haveMarkets.has(name)) {
      add(`add plugin marketplace ${name} (${source})`, (io) => {
        cli.addMarketplace(source, env);
        io.record({ op: "marketplace", name });
      });
    }
  }
  for (const id of toInstall) {
    add(`install plugin ${id}`, (io) => {
      cli.installPlugin(id, env);
      io.record({ op: "plugin", id });
    });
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
  if (options.dryRun) return applyLocked(ctx, names, options);
  return writeStore(ctx.home, "apply", () => applyLocked(ctx, names, options));
}

function applyLocked(
  ctx: Context,
  names: string[],
  options: PlanOptions & { dryRun?: boolean },
): ApplyResult {
  const profiles = loadProfiles(ctx.home);
  const store = storePaths(ctx.home);
  if (!hasStoreContent(ctx)) {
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
    // Every apply that changes something keeps a manifest, even one that only creates
    const manifest: ApplyManifest = {
      version: 1,
      kind: "apply",
      profile: name,
      dir: profile.dir,
      created: new Date().toISOString(),
      entries: [],
    };
    const io: ActionIO = {
      backup: backupDir,
      record: (entry) => {
        manifest.entries.push(entry);
        writeJsonAtomic(path.join(backupDir(), MANIFEST), manifest);
      },
    };
    for (const action of plan.actions) {
      try {
        action.run(io);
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
  const storeExists = hasStoreContent(ctx);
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
  return writeStore(ctx.home, "add", () => addProfileLocked(ctx, name, dir));
}

function addProfileLocked(ctx: Context, name: string, dir?: string): Profile {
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
  return writeStore(ctx.home, "remove", () => removeProfileLocked(ctx, name));
}

function removeProfileLocked(ctx: Context, name: string): Profile {
  const profiles = loadProfiles(ctx.home);
  const profile = getProfile(profiles, name);
  if (profile.default) throw new Error(`"${name}" is the default profile (~/.claude) and stays`);
  delete profiles.profiles[name];
  saveProfiles(profiles, ctx.home);
  return profile;
}

/**
 * Share an item (or a whole group) with a profile again, or stop sharing it. Only
 * the rule changes; the next apply makes the profile follow it, and an item it
 * stops sharing becomes its own copy, never a deletion.
 */
export function setShare(ctx: Context, name: string, id: string, share: boolean): Profile {
  return writeStore(ctx.home, "share", () => {
    const profiles = loadProfiles(ctx.home);
    const profile = getProfile(profiles, name);
    if (!knownItem(ctx.home, id)) {
      throw new StoreError("NOT_FOUND", `Nothing called "${id}" in the shared setup`);
    }
    const rule = changeRule(profile.share, id, share);
    if (rule) profile.share = rule;
    else delete profile.share;
    saveProfiles(profiles, ctx.home);
    return profile;
  });
}

/** Give a profile a label of the user's own, or take it away with an empty one. */
/**
 * Send a profile's status line through `dummie claude statusline` (on) so its usage
 * is recorded, or put back the status line it had (off). The original is kept in
 * profiles.json, and the shim the setting points at is written first.
 */
export function setUsageTracking(
  ctx: Context,
  name: string,
  on: boolean,
): { tracking: boolean; settings: string; shim?: string } {
  return writeStore(ctx.home, "usage", () => {
    const profiles = loadProfiles(ctx.home);
    const profile = getProfile(profiles, name);
    const file = path.join(profile.dir, "settings.json");
    const settings = readJson<Json>(file) ?? {};
    if (!isPlainObject(settings)) throw new Error(`${file} is not a JSON object`);
    let shim: string | undefined;
    if (on) {
      if (!profile.usage) {
        const mine = settings.statusLine;
        profile.usage = mine !== undefined && !isBridge(mine) ? { original: mine } : {};
      }
      shim = writeShim(ctx.home);
      const wrapped = isBridge(settings.statusLine) ? profile.usage.original : settings.statusLine;
      settings.statusLine = bridgeStatusLine(ctx.home, wrapped);
    } else if (profile.usage) {
      if (isBridge(settings.statusLine) || settings.statusLine === undefined) {
        if (profile.usage.original !== undefined) settings.statusLine = profile.usage.original;
        else delete settings.statusLine;
      }
      delete profile.usage;
    }
    writeJsonAtomic(file, settings);
    saveProfiles(profiles, ctx.home);
    return { tracking: on, settings: file, ...(shim ? { shim } : {}) };
  });
}

export function setLabel(ctx: Context, name: string, label: string): Profile {
  return writeStore(ctx.home, "label", () => {
    const profiles = loadProfiles(ctx.home);
    const profile = getProfile(profiles, name);
    const text = label.trim().slice(0, 60);
    if (text) profile.label = text;
    else delete profile.label;
    saveProfiles(profiles, ctx.home);
    return profile;
  });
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

// ---------------------------------------------------------------- backups

/** Each backup folder that can be restored holds this file. */
const MANIFEST = "manifest.json";

/** A copy of the store's own files, taken before capture, migration and restore. */
export interface StoreManifest {
  version: 1;
  kind: "store";
  label: string;
  created: string;
  /** Names of the store files the snapshot holds; the others did not exist. */
  items: string[];
}

/** Written into the folder where a restore moved what it took away. */
interface SafetyManifest {
  version: 1;
  kind: "safety";
  of: string;
  created: string;
}

export interface BackupInfo {
  /** Folder name inside backups/, used to restore it. */
  id: string;
  kind: "apply" | "store" | "safety" | "unknown";
  /** ISO time it was made, when known. */
  created?: string;
  /** For an apply backup: the profile it changed. */
  profile?: string;
  /** For a store snapshot: what took it (capture, migrate, restore). */
  label?: string;
  /** How many changes an apply backup can undo. */
  changes?: number;
  restorable: boolean;
}

/** Backups of the store, newest first. */
export function listBackups(ctx: Context): BackupInfo[] {
  loadProfiles(ctx.home); // moves a schema 1 store first
  const dir = storePaths(ctx.home).backups;
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((id) => fs.statSync(path.join(dir, id)).isDirectory())
    .sort()
    .reverse()
    .map((id) => describeBackup(dir, id));
}

function describeBackup(dir: string, id: string): BackupInfo {
  let manifest: Partial<ApplyManifest | StoreManifest | SafetyManifest> | undefined;
  try {
    manifest = readJson(path.join(dir, id, MANIFEST));
  } catch {
    manifest = undefined;
  }
  switch (manifest?.kind) {
    case "apply": {
      const m = manifest as Partial<ApplyManifest>;
      return {
        id,
        kind: "apply",
        created: m.created,
        profile: m.profile,
        changes: m.entries?.length ?? 0,
        restorable: Array.isArray(m.entries) && typeof m.dir === "string",
      };
    }
    case "store": {
      const m = manifest as Partial<StoreManifest>;
      return {
        id,
        kind: "store",
        created: m.created,
        label: m.label,
        restorable: Array.isArray(m.items),
      };
    }
    case "safety":
      return { id, kind: "safety", created: manifest.created, restorable: false };
    default:
      // Made before manifests existed (2.1 and older): kept for reference only
      return { id, kind: "unknown", restorable: false };
  }
}

export interface RestoreResult {
  id: string;
  kind: "apply" | "store";
  /** Paths put back from the backup. */
  restored: string[];
  /** Paths the apply had created, moved into the safety folder. */
  removed: string[];
  /** What was left as it is, and why. */
  left: { item: string; reason: string }[];
  /** Where the state from before the restore was kept. */
  safety?: string;
}

/**
 * Put a backup back. A store snapshot replaces the store's files; an apply backup
 * undoes that apply in its profile. Whatever the restore replaces or removes is kept
 * in a new backup folder first, so nothing is deleted.
 */
export function restoreBackup(ctx: Context, id: string): RestoreResult {
  return writeStore(ctx.home, "restore", () => {
    const backups = storePaths(ctx.home).backups;
    if (
      !/^[\w.-]+$/.test(id) ||
      id === "." ||
      id === ".." ||
      !fs.existsSync(path.join(backups, id))
    ) {
      throw new StoreError("NOT_FOUND", `No backup named "${id}"`);
    }
    const info = describeBackup(backups, id);
    if (!info.restorable) {
      throw new StoreError(
        "NOT_RESTORABLE",
        info.kind === "safety"
          ? `"${id}" holds what an earlier restore replaced; copy files from it by hand if needed`
          : `"${id}" was made before backups recorded their changes, so it cannot be restored automatically`,
      );
    }
    const source = path.join(backups, id);
    const manifest = readJson<ApplyManifest | StoreManifest>(path.join(source, MANIFEST));
    if (manifest?.kind === "store") return restoreStore(ctx, id, source, manifest);
    return restoreApply(ctx, id, source, manifest as ApplyManifest);
  });
}

function restoreStore(
  ctx: Context,
  id: string,
  source: string,
  manifest: StoreManifest,
): RestoreResult {
  const result: RestoreResult = { id, kind: "store", restored: [], removed: [], left: [] };
  // No pruning here: it could delete the very backup being restored
  result.safety = snapshotStore(ctx.home, "before-restore", false);
  for (const item of storeItems(ctx.home)) {
    const name = path.basename(item);
    const kept = path.join(source, name);
    const wanted = manifest.items.includes(name) && !!lstatSafe(kept);
    if (lstatSafe(item)) {
      fs.rmSync(item, { recursive: true, force: true });
      if (!wanted) result.removed.push(name);
    }
    if (wanted) {
      fs.cpSync(kept, item, { recursive: true, verbatimSymlinks: true });
      if (name === "mcp.json") fs.chmodSync(item, 0o600);
      result.restored.push(name);
    }
  }
  return result;
}

function restoreApply(
  ctx: Context,
  id: string,
  source: string,
  manifest: ApplyManifest,
): RestoreResult {
  const result: RestoreResult = { id, kind: "apply", restored: [], removed: [], left: [] };
  const safetyDir = path.join(
    storePaths(ctx.home).backups,
    `${stamp()}-restore-${manifest.profile}`,
  );
  const safety = () => {
    if (!result.safety) {
      ensureDir(safetyDir);
      const note: SafetyManifest = {
        version: 1,
        kind: "safety",
        of: id,
        created: new Date().toISOString(),
      };
      writeJsonAtomic(path.join(safetyDir, MANIFEST), note);
      result.safety = safetyDir;
    }
    return safetyDir;
  };
  const inside = (base: string, rel: string) => {
    const full = path.resolve(base, rel);
    const r = path.relative(base, full);
    if (r === "" || r.startsWith("..") || path.isAbsolute(r)) {
      throw new Error(`The backup's record points outside it: ${rel}`);
    }
    return full;
  };
  const relName = (p: string) => {
    const r = path.relative(manifest.dir, p);
    return r && !r.startsWith("..") && !path.isAbsolute(r) ? r : path.basename(p);
  };
  // Keep what is there now, then take it away
  const moveAside = (p: string) => {
    // A folder may come back after things inside it were moved aside: keep both
    let to = path.join(safety(), relName(p));
    for (let n = 2; lstatSafe(to); n++) to = path.join(safety(), `${relName(p)}.${n}`);
    movePath(p, to);
  };

  for (const entry of [...manifest.entries].reverse()) {
    try {
      switch (entry.op) {
        case "path": {
          const shown = displayPath(entry.path);
          if (entry.backup) {
            const kept = inside(source, entry.backup);
            if (!lstatSafe(kept)) {
              result.left.push({ item: shown, reason: "its copy is missing from the backup" });
              break;
            }
            if (lstatSafe(entry.path)) moveAside(entry.path);
            fs.mkdirSync(path.dirname(entry.path), { recursive: true });
            fs.cpSync(kept, entry.path, { recursive: true, verbatimSymlinks: true });
            result.restored.push(shown);
          } else if (!lstatSafe(entry.path)) {
            // already gone
          } else if (entry.kind === "dir") {
            if (fs.readdirSync(entry.path).length === 0) {
              fs.rmdirSync(entry.path);
              result.removed.push(shown);
            } else {
              result.left.push({ item: shown, reason: "it is not empty" });
            }
          } else if (
            (entry.kind === "link" && entry.target && isLinkTo(entry.path, entry.target)) ||
            (entry.kind === "file" &&
              fs.statSync(entry.path).isFile() &&
              entry.sha256 === fileSha(entry.path))
          ) {
            moveAside(entry.path);
            result.removed.push(shown);
          } else {
            result.left.push({ item: shown, reason: "it changed after the apply" });
          }
          break;
        }
        case "mcp": {
          const shown = displayPath(entry.path);
          const latest = readJson<Json>(entry.path);
          if (!latest) {
            result.left.push({ item: shown, reason: "the file is gone" });
            break;
          }
          writeJsonAtomic(
            path.join(safety(), "mcp-servers.json"),
            {
              file: shown,
              hadMcpServers: "mcpServers" in latest,
              mcpServers: latest.mcpServers ?? null,
            },
            0o600,
          );
          const kept = entry.backup
            ? readJson<{ hadMcpServers?: boolean; mcpServers?: unknown }>(
                inside(source, entry.backup),
              )
            : undefined;
          const next = { ...latest };
          if (kept?.hadMcpServers) next.mcpServers = kept.mcpServers;
          else delete next.mcpServers;
          if (!entry.backup && Object.keys(next).length === 0) {
            // The apply created the file and nothing else was written to it since
            moveAside(entry.path);
            result.removed.push(shown);
            break;
          }
          writeJsonAtomic(entry.path, next, fs.statSync(entry.path).mode & 0o777);
          result.restored.push(`${shown} (MCP servers)`);
          break;
        }
        case "marketplace":
          result.left.push({
            item: `plugin marketplace ${entry.name}`,
            reason: "plugins are not undone; remove it with `claude plugin marketplace remove`",
          });
          break;
        case "plugin":
          result.left.push({
            item: `plugin ${entry.id}`,
            reason: "plugins are not undone; remove it with `claude plugin uninstall`",
          });
          break;
      }
    } catch (error) {
      const item = "path" in entry ? displayPath(entry.path) : entry.op;
      result.left.push({ item, reason: errorMessage(error) });
    }
  }
  return result;
}

// ---------------------------------------------------------------- helpers

/** True once something was captured: profiles alone do not make a store. */
export function hasStoreContent(ctx: Context): boolean {
  loadProfiles(ctx.home); // moves a schema 1 store first
  return storeItems(ctx.home).some((p) => fs.existsSync(p));
}

/** The store files a snapshot holds, by name inside the store folder. */
function storeItems(home: string): string[] {
  const store = storePaths(home);
  return [
    store.shared,
    store.settingsBase,
    store.mcp,
    store.plugins,
    store.accountPlugins,
    store.captured,
  ];
}

function snapshotStore(home: string, label: string, prune = true): string | undefined {
  const store = storePaths(home);
  const items = storeItems(home).filter((p) => fs.existsSync(p));
  if (items.length === 0) return undefined;
  const dir = path.join(store.backups, `${stamp()}-${label}`);
  for (const item of items) {
    fs.cpSync(item, path.join(dir, path.basename(item)), {
      recursive: true,
      verbatimSymlinks: true,
    });
  }
  const manifest: StoreManifest = {
    version: 1,
    kind: "store",
    label,
    created: new Date().toISOString(),
    items: items.map((p) => path.basename(p)),
  };
  writeJsonAtomic(path.join(dir, MANIFEST), manifest);
  if (prune) pruneBackups(store.backups);
  return dir;
}

/** Folders above `p` that do not exist yet, outermost first. */
function missingParents(p: string): string[] {
  const out: string[] = [];
  for (let dir = path.dirname(p); !lstatSafe(dir); dir = path.dirname(dir)) {
    out.unshift(dir);
    if (path.dirname(dir) === dir) break;
  }
  return out;
}

/** Record folders an action created on the way, so restore can remove them when empty. */
function recordDirs(io: ActionIO, dirs: string[]): void {
  for (const dir of dirs) io.record({ op: "path", path: dir, kind: "dir" });
}

function fileSha(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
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

function displayPath(p: string): string {
  const home = os.homedir();
  return p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export { storeHome };
