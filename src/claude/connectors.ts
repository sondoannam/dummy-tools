import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { findExecutable, spawnArgs } from "./cli";
import { loadProfiles, type Profile, profileEnv } from "./store";

/**
 * Connectors added on claude.ai (Gmail, Drive and the like) belong to the claude.ai
 * account: their sign-in lives with Anthropic, not in the profile's folder, so
 * nothing can copy them. What dummie can do is say which ones each account has,
 * so the user can connect the missing ones once on claude.ai.
 */

export type ConnectorState = "connected" | "needs-auth" | "failed" | "other";

export interface Connector {
  name: string;
  state: ConnectorState;
}

export interface ProfileConnectors {
  profile: string;
  /** null when `claude mcp list` could not run for this profile. */
  connectors: Connector[] | null;
  error?: string;
}

/** Runs `claude mcp list` with this environment and returns what it prints. */
export type McpLister = (env: NodeJS.ProcessEnv) => Promise<string>;

const LINE = /^claude\.ai (.+?): .* - (.+)$/;

/** The claude.ai connectors in the output of `claude mcp list`. */
export function parseConnectors(stdout: string): Connector[] {
  const seen = new Map<string, Connector>();
  for (const raw of stdout.split(/\r?\n/)) {
    const m = LINE.exec(raw.trim());
    if (!m) continue;
    const name = m[1].trim();
    const status = m[2];
    const state: ConnectorState = /✓|^[^A-Za-z]*connected\b/i.test(status)
      ? "connected"
      : /auth/i.test(status)
        ? "needs-auth"
        : /fail/i.test(status)
          ? "failed"
          : "other";
    if (!seen.has(name)) seen.set(name, { name, state });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The real lister. It runs in a new empty folder, which Claude Code has not
 * trusted, so no project `.mcp.json` counts, and, as `claude mcp list --help`
 * says, user, plugin and managed stdio servers are not started there (they show
 * "Not checked"). Only remote servers are checked.
 */
export function realMcpLister(env: NodeJS.ProcessEnv = process.env): McpLister | undefined {
  const bin = findExecutable("claude", env);
  if (!bin) return undefined;
  return (runEnv) =>
    new Promise((resolve, reject) => {
      const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-mcp-"));
      const spec = spawnArgs(bin, ["mcp", "list"]);
      const child = spawn(spec.command, spec.args, {
        cwd,
        env: runEnv,
        shell: spec.shell,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      let err = "";
      let settled = false;
      const timers: NodeJS.Timeout[] = [];
      const settle = (error: Error | null) => {
        if (settled) return;
        settled = true;
        for (const t of timers) clearTimeout(t);
        fs.rmSync(cwd, { recursive: true, force: true });
        if (error) reject(error);
        else resolve(out);
      };
      child.stdout.setEncoding("utf8").on("data", (d: string) => {
        out += d;
      });
      child.stderr.setEncoding("utf8").on("data", (d: string) => {
        err += d;
      });
      // Give up after 90 s whether or not the child goes quietly; a child that
      // ignores the first signal gets a hard kill a few seconds later.
      timers.push(
        setTimeout(() => {
          child.kill();
          const hard = setTimeout(() => child.kill("SIGKILL"), 5_000);
          hard.unref();
          settle(new Error("claude mcp list took too long"));
        }, 90_000),
      );
      child.on("error", (e) => settle(e));
      child.on("close", (code) => {
        if (code === 0) settle(null);
        else settle(new Error(err.trim() || `claude mcp list exited with ${code}`));
      });
    });
}

/** Each profile's claude.ai connectors, checked side by side. */
export async function connectorsByProfile(
  home: string,
  lister: McpLister | undefined,
  base: NodeJS.ProcessEnv = process.env,
): Promise<ProfileConnectors[]> {
  const profiles = Object.entries(loadProfiles(home).profiles) as [string, Profile][];
  return Promise.all(
    profiles.map(async ([name, profile]): Promise<ProfileConnectors> => {
      if (!lister) {
        return { profile: name, connectors: null, error: "Claude Code is not installed" };
      }
      try {
        return {
          profile: name,
          connectors: parseConnectors(await lister(profileEnv(profile, base))),
        };
      } catch (error) {
        return {
          profile: name,
          connectors: null,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}
