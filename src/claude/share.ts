import * as fs from "node:fs";
import * as path from "node:path";
import { isPlainObject, readJson } from "./fsutil";
import type { PluginsFile } from "./ops";
import {
  ACCOUNT_SKILL_ENTRIES,
  SHARED_DIRS,
  SHARED_FILES,
  type ShareRule,
  SKILL_DIR,
  storePaths,
} from "./store";

/**
 * Selective sharing (plan 2026-12-15-desktop-app, core item 4). Every part of the
 * store has an id: a whole folder (`agents`), a file (`CLAUDE.md`), `settings`,
 * or one entry of a group (`skills/foo`, `mcp/context7`, `plugins/x@market`).
 * A group's own name (`skills`, `mcp`, `plugins`) stands for all of its entries.
 */
export const GROUPS = [SKILL_DIR, "mcp", "plugins"] as const;

export interface SetupEntry {
  id: string;
  group: string;
  name: string;
  note?: string;
}

/** The group an id belongs to, or the id itself for a folder, file or `settings`. */
export function categoryOf(id: string): string {
  const slash = id.indexOf("/");
  return slash === -1 ? id : id.slice(0, slash);
}

/** Whether a profile with this rule takes the item from the store. */
export function isShared(rule: ShareRule | undefined, id: string): boolean {
  if (!rule) return true;
  if (rule.include?.includes(id)) return true;
  return !(rule.skip?.includes(id) || rule.skip?.includes(categoryOf(id)));
}

/**
 * The rule after sharing (or no longer sharing) one item or a whole group. An item
 * inside a skipped group is shared again by an exception; a group drops the
 * exceptions of its entries, so it reads as one choice.
 */
export function changeRule(
  rule: ShareRule | undefined,
  id: string,
  share: boolean,
): ShareRule | undefined {
  const skip = new Set(rule?.skip ?? []);
  const include = new Set(rule?.include ?? []);
  const cat = categoryOf(id);
  if (id === cat) {
    for (const set of [skip, include]) {
      for (const entry of [...set])
        if (categoryOf(entry) === cat && entry !== cat) set.delete(entry);
    }
    if (share) skip.delete(id);
    else skip.add(id);
  } else if (share) {
    skip.delete(id);
    if (skip.has(cat)) include.add(id);
  } else {
    include.delete(id);
    if (!skip.has(cat)) skip.add(id);
  }
  const next: ShareRule = {};
  if (skip.size) next.skip = [...skip].sort();
  if (include.size) next.include = [...include].sort();
  return next.skip || next.include ? next : undefined;
}

/** Everything the store holds, in the order the app lists it. */
export function setupEntries(home: string): SetupEntry[] {
  const store = storePaths(home);
  const out: SetupEntry[] = [];
  const count = (dir: string) => {
    let n = 0;
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(d, e.name));
        else n++;
      }
    };
    walk(dir);
    return n;
  };

  for (const file of SHARED_FILES) {
    if (fs.existsSync(path.join(store.shared, file))) {
      out.push({ id: file, group: "Instructions", name: file });
    }
  }
  for (const dir of SHARED_DIRS) {
    const full = path.join(store.shared, dir);
    if (!fs.existsSync(full)) continue;
    const n = count(full);
    out.push({
      id: dir,
      group: "Folders",
      name: `${dir}/`,
      note: `${n} ${n === 1 ? "file" : "files"}`,
    });
  }
  const skills = path.join(store.shared, SKILL_DIR);
  if (fs.existsSync(skills)) {
    for (const entry of fs.readdirSync(skills).sort()) {
      if (ACCOUNT_SKILL_ENTRIES.has(entry)) continue;
      out.push({ id: `${SKILL_DIR}/${entry}`, group: "Skills", name: entry });
    }
  }
  if (fs.existsSync(store.settingsBase)) {
    out.push({ id: "settings", group: "Settings", name: "settings.json" });
  }
  const mcp = readJson<Record<string, unknown>>(store.mcp);
  if (isPlainObject(mcp?.mcpServers)) {
    for (const name of Object.keys(mcp.mcpServers).sort()) {
      out.push({ id: `mcp/${name}`, group: "MCP servers", name });
    }
  }
  const plugins = readJson<PluginsFile>(store.plugins);
  for (const id of [...(plugins?.plugins ?? [])].sort()) {
    const at = id.lastIndexOf("@");
    out.push({
      id: `plugins/${id}`,
      group: "Plugins",
      name: at > 0 ? id.slice(0, at) : id,
      note:
        at < 0
          ? undefined
          : id.slice(at + 1) === "dummie-account"
            ? "from the Claude account"
            : `from ${id.slice(at + 1)}`,
    });
  }
  return out;
}

/** True when the id names something in the store, or a whole group. */
export function knownItem(home: string, id: string): boolean {
  if ((GROUPS as readonly string[]).includes(id)) return true;
  return setupEntries(home).some((e) => e.id === id);
}
