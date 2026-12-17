import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

/** Find an executable on PATH (with PATHEXT on Windows). DUMMIE_CLAUDE_BIN overrides `claude`. */
export function findExecutable(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  if (name === "claude" && env.DUMMIE_CLAUDE_BIN) {
    return fs.existsSync(env.DUMMIE_CLAUDE_BIN) ? env.DUMMIE_CLAUDE_BIN : undefined;
  }
  const exts =
    process.platform === "win32"
      ? (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)
      : [""];
  for (const dir of (env.PATH ?? env.Path ?? "").split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // not here
      }
    }
  }
  return undefined;
}

/** Quote one argument for cmd.exe, which runs .cmd/.bat shims on Windows. */
function quoteForCmd(arg: string): string {
  if (arg !== "" && !/[\s"&|<>^%!()]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

/** How to spawn a resolved executable: .cmd/.bat shims on Windows need a shell. */
export function spawnArgs(bin: string, args: string[]) {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(bin)) {
    return {
      command: [bin, ...args].map(quoteForCmd).join(" "),
      args: [] as string[],
      shell: true,
    };
  }
  return { command: bin, args, shell: false };
}

export interface MarketplaceInfo {
  name: string;
  source: string;
  repo?: string;
  url?: string;
  path?: string;
  ref?: string;
}

export interface PluginInfo {
  id: string;
  scope: string;
  enabled: boolean;
  version?: string;
  /** Where the plugin's files are; given for plugins that come with the account. */
  installPath?: string;
}

/** The parts of the `claude` CLI that profile sync uses. Tests pass a fake. */
export interface ClaudeCli {
  listMarketplaces(env: NodeJS.ProcessEnv): MarketplaceInfo[];
  listPlugins(env: NodeJS.ProcessEnv): PluginInfo[];
  addMarketplace(source: string, env: NodeJS.ProcessEnv): void;
  installPlugin(id: string, env: NodeJS.ProcessEnv): void;
}

function lastJsonValue(stdout: string): unknown {
  const text = stdout.trim();
  try {
    return JSON.parse(text);
  } catch {
    // `--json` on add/install prints the result object on the last line
    const lines = text.split(/\r?\n/);
    return JSON.parse(lines[lines.length - 1]);
  }
}

/** The real `claude` CLI, or undefined when it is not installed. */
export function realClaudeCli(env: NodeJS.ProcessEnv = process.env): ClaudeCli | undefined {
  const bin = findExecutable("claude", env);
  if (!bin) return undefined;

  const run = (args: string[], runEnv: NodeJS.ProcessEnv): unknown => {
    const spec = spawnArgs(bin, args);
    const res = spawnSync(spec.command, spec.args, {
      env: runEnv,
      encoding: "utf8",
      shell: spec.shell,
      timeout: 5 * 60 * 1000,
      windowsHide: true,
    });
    if (res.error) throw res.error;
    let parsed: unknown;
    try {
      parsed = lastJsonValue(res.stdout ?? "");
    } catch {
      parsed = undefined;
    }
    if (res.status !== 0) {
      const detail =
        (parsed as { message?: string } | undefined)?.message ??
        (res.stderr || res.stdout || "").trim();
      throw new Error(`claude ${args.join(" ")} failed: ${detail}`);
    }
    return parsed;
  };

  return {
    listMarketplaces: (e) =>
      (run(["plugin", "marketplace", "list", "--json"], e) ?? []) as MarketplaceInfo[],
    listPlugins: (e) => (run(["plugin", "list", "--json"], e) ?? []) as PluginInfo[],
    addMarketplace: (source, e) => {
      run(["plugin", "marketplace", "add", source, "--scope", "user", "--json"], e);
    },
    installPlugin: (id, e) => {
      run(["plugin", "install", id, "--scope", "user", "--json"], e);
    },
  };
}

/** The argument `claude plugin marketplace add` takes to recreate a marketplace. */
export function marketplaceSource(m: MarketplaceInfo): string | undefined {
  switch (m.source) {
    case "github":
      return m.repo ? (m.ref ? `${m.repo}#${m.ref}` : m.repo) : undefined;
    case "git":
      return m.url ? (m.ref ? `${m.url}#${m.ref}` : m.url) : undefined;
    case "url":
      return m.url;
    case "directory":
    case "file":
      return m.path;
    default:
      // claude.ai marketplaces belong to the signed-in account
      return undefined;
  }
}

/** Plugins that belong to the machine, not to the account or one session. */
export function isPortablePlugin(p: PluginInfo): boolean {
  return p.scope === "user" && p.enabled && !/@(synced|inline|skills-dir)$/.test(p.id);
}
