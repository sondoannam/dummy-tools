import * as fs from "node:fs";
import * as path from "node:path";
import { deepEqual, isLinkTo, isPlainObject, lstatSafe, readJson, sameFileContent } from "./fsutil";
import {
  ACCOUNT_MARKETPLACE,
  accountPluginNames,
  type Context,
  desiredSettings,
  type PluginsFile,
} from "./ops";
import { categoryOf, isShared, setupEntries } from "./share";
import { claudeJsonPath, loadProfiles, type Profile, storePaths } from "./store";

/** How one profile stands with one item of the store. */
export type CellState = "shared" | "local" | "differs" | "missing";

export interface SetupRow {
  id: string;
  group: string;
  name: string;
  note?: string;
  /** By profile name. */
  cells: Record<string, CellState>;
}

export interface SetupMatrix {
  items: SetupRow[];
  captured: { at: string; from: string } | null;
  /** Plugins of the captured profile that capture left out, and why. */
  skippedPlugins: { id: string; reason: string }[];
}

type Json = Record<string, unknown>;

/**
 * Which part of the store each profile shares, and whether it is in step. Reads
 * the profiles' folders, `settings.json` and the `mcpServers` key of `.claude.json`
 * only; nothing is written. Plugins are judged from `enabledPlugins` in
 * `settings.json`, so the matrix needs no `claude` CLI.
 */
export function setupMatrix(ctx: Context): SetupMatrix {
  const store = storePaths(ctx.home);
  const profiles = Object.entries(loadProfiles(ctx.home).profiles);
  const entries = setupEntries(ctx.home);
  const servers = new Map<string, Json | undefined>();
  const mcpOf = (p: Profile) => {
    const key = claudeJsonPath(p);
    if (!servers.has(key)) {
      let found: Json | undefined;
      try {
        const json = readJson<Json>(key);
        found = isPlainObject(json?.mcpServers) ? json.mcpServers : undefined;
      } catch {
        found = undefined; // a file Claude Code is writing right now reads as no servers
      }
      servers.set(key, found);
    }
    return servers.get(key);
  };
  const storeMcp = readJson<Json>(store.mcp)?.mcpServers as Json | undefined;

  const state = (name: string, p: Profile, id: string): CellState => {
    if (!isShared(p.share, id)) return "local";
    const cat = categoryOf(id);
    const pathState = (target: string, source: string): CellState => {
      if (fs.statSync(source).isDirectory()) {
        if (isLinkTo(target, source)) return "shared";
      } else if (sameFileContent(target, source)) return "shared";
      return lstatSafe(target) ? "differs" : "missing";
    };
    if (cat === "skills" || !id.includes("/")) {
      if (id === "settings") {
        const want = desiredSettings(ctx, name, p);
        if (!want) return "shared";
        if (deepEqual(want.current, want.desired)) return "shared";
        return fs.existsSync(want.file) ? "differs" : "missing";
      }
      return pathState(path.join(p.dir, id), path.join(store.shared, id));
    }
    if (cat === "mcp") {
      const server = id.slice(4);
      const have = mcpOf(p);
      if (!have || !(server in have)) return "missing";
      return deepEqual(have[server], storeMcp?.[server]) ? "shared" : "differs";
    }
    // plugins
    const plugin = id.slice(8);
    const at = plugin.lastIndexOf("@");
    if (
      plugin.slice(at + 1) === ACCOUNT_MARKETPLACE &&
      accountPluginNames(p.dir).has(plugin.slice(0, at))
    ) {
      return "shared"; // its own account brings the same plugin
    }
    const settings = readJson<Json>(path.join(p.dir, "settings.json"));
    const enabled = settings?.enabledPlugins as Json | undefined;
    return isPlainObject(enabled) && enabled[plugin] ? "shared" : "missing";
  };

  const items = entries.map((e) => ({
    ...e,
    cells: Object.fromEntries(profiles.map(([name, p]) => [name, state(name, p, e.id)])),
  }));
  const captured = readJson<{ at?: unknown; from?: unknown }>(store.captured);
  const stored = readJson<PluginsFile>(store.plugins);
  return {
    items,
    skippedPlugins: Array.isArray(stored?.skipped) ? stored.skipped : [],
    captured:
      typeof captured?.at === "string" && typeof captured.from === "string"
        ? { at: captured.at, from: captured.from }
        : null,
  };
}

/** Which account a profile is signed in to, for display only (decision 0007). */
export function accountOf(profile: Profile): string | undefined {
  let json: Json | undefined;
  try {
    json = readJson<Json>(claudeJsonPath(profile));
  } catch {
    return undefined;
  }
  const account = json?.oauthAccount;
  if (!isPlainObject(account)) return undefined;
  // Only these two fields are read; tokens never live in this file, and nothing is kept
  const email = typeof account.emailAddress === "string" ? account.emailAddress : undefined;
  const org = typeof account.organizationName === "string" ? account.organizationName : undefined;
  if (email && org) return `${email} (${org})`;
  return email ?? org;
}
