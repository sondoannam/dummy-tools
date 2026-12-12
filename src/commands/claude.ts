import { existsSync } from "node:fs";
import type { Command } from "commander";

/** Load the profile-sync code only when a `dummie claude` command runs. */
async function load() {
  const ops = await import("../claude/ops");
  const { realClaudeCli } = await import("../claude/cli");
  const ctx = { home: ops.storeHome(), cli: realClaudeCli(), log: console.log };
  return { ops, ctx };
}

/** Run an action and turn thrown errors into a message and exit code 1. */
function action<A extends unknown[]>(fn: (...args: A) => Promise<void> | void) {
  return async (...args: A) => {
    try {
      await fn(...args);
    } catch (error) {
      console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  };
}

export function registerClaude(program: Command): void {
  const claude = program
    .command("claude")
    .description("share Claude Code setup across accounts (profiles) and switch between them")
    .addHelpText(
      "after",
      `
Each profile is a Claude Code config directory with its own login.
Skills, agents, commands, hooks, rules, CLAUDE.md, settings, MCP servers and
plugins come from one store (~/.dummie/claude). Logins are never read or copied.

Typical first run:
  dummie claude capture          # copy your current ~/.claude setup into the store
  dummie claude add alt          # new profile in ~/.claude-alt with the same setup
  dummie claude run alt          # start Claude Code there, then /login once
When one account hits its limit, quit and run \`dummie claude run <other>\`.`,
    );

  claude
    .command("capture")
    .description("copy the shareable setup of a profile into the store")
    .option("-f, --from <profile>", "profile to copy from", "main")
    .action(
      action(async (options: { from: string }) => {
        const { ops, ctx } = await load();
        const res = ops.capture(ctx, options.from);
        console.log(`Captured from "${options.from}" into ${ctx.home}:`);
        for (const item of res.copied) console.log(`  + ${item}`);
        if (res.copied.length === 0) console.log("  (nothing to copy)");
        for (const w of res.warnings) console.warn(`Warning: ${w}`);
        console.log("Next: `dummie claude apply --dry-run` to see what apply would change.");
      }),
    );

  claude
    .command("add")
    .description("add a profile (a new config directory) and apply the store to it")
    .argument("<name>", "profile name, e.g. alt")
    .option("--dir <path>", "config directory (default ~/.claude-<name>)")
    .option("--no-apply", "only register the profile")
    .action(
      action(async (name: string, options: { dir?: string; apply: boolean }) => {
        const { ops, ctx } = await load();
        const profile = ops.addProfile(ctx, name, options.dir);
        console.log(`Added profile "${name}" at ${profile.dir}`);
        if (options.apply && existsSync(ctx.home)) {
          report(ops.apply(ctx, [name]), false);
        }
        console.log(
          `Sign in once with \`dummie claude run ${name}\`, then /login inside Claude Code.`,
        );
      }),
    );

  claude
    .command("remove")
    .description("forget a profile (its directory and login are left on disk)")
    .argument("<name>", "profile name")
    .action(
      action(async (name: string) => {
        const { ops, ctx } = await load();
        const profile = ops.removeProfile(ctx, name);
        console.log(`Removed profile "${name}". ${profile.dir} was left as it is.`);
      }),
    );

  claude
    .command("apply")
    .description("bring profiles in line with the store (backs up whatever it replaces)")
    .argument("[profiles...]", "profiles to update (default: all)")
    .option("--dry-run", "only list the changes")
    .option("--no-plugins", "skip installing plugins")
    .action(
      action(async (names: string[], options: { dryRun?: boolean; plugins: boolean }) => {
        const { ops, ctx } = await load();
        const { loadProfiles } = await import("../claude/store");
        const targets = names.length > 0 ? names : Object.keys(loadProfiles(ctx.home).profiles);
        const res = ops.apply(ctx, targets, { dryRun: options.dryRun, plugins: options.plugins });
        report(res, !!options.dryRun);
      }),
    );

  claude
    .command("status")
    .description("list profiles, whether each is signed in, and what differs from the store")
    .action(
      action(async () => {
        const { ops, ctx } = await load();
        for (const s of ops.status(ctx)) {
          const login = !s.exists ? "no directory yet" : s.loggedIn ? "signed in" : "not signed in";
          const sync = s.pending.length === 0 ? "in sync" : `${s.pending.length} change(s) pending`;
          const tag = s.profile.default ? " (default)" : "";
          console.log(`${s.name}${tag}  ${s.profile.dir}  ${login}, ${sync}`);
          for (const p of s.pending) console.log(`    - ${p}`);
        }
        if (!existsSync(ctx.home)) {
          console.log("The store is empty: run `dummie claude capture` first.");
        }
      }),
    );

  claude
    .command("run")
    .description("start Claude Code with a profile (arguments after -- go to claude)")
    .argument("<name>", "profile name")
    .argument("[args...]", "arguments for claude")
    .passThroughOptions()
    .allowUnknownOption()
    .action(
      action(async (name: string, args: string[]) => {
        const { getProfile, loadProfiles, profileEnv, storeHome } = await import("../claude/store");
        const { findExecutable, spawnArgs } = await import("../claude/cli");
        const { spawn } = await import("node:child_process");
        const profile = getProfile(loadProfiles(storeHome()), name);
        const bin = findExecutable("claude");
        if (!bin) throw new Error("The claude CLI was not found on PATH");
        // `dummie claude run alt -- --resume`: the separator is not for claude
        const spec = spawnArgs(bin, args[0] === "--" ? args.slice(1) : args);
        const child = spawn(spec.command, spec.args, {
          env: profileEnv(profile),
          shell: spec.shell,
          stdio: "inherit",
        });
        // Ctrl+C belongs to Claude Code while it runs
        process.on("SIGINT", () => {});
        child.on("exit", (code, signal) => {
          if (signal) {
            // Drop the no-op handler so the same signal ends this process too
            process.removeAllListeners("SIGINT");
            process.kill(process.pid, signal);
          } else process.exit(code ?? 0);
        });
      }),
    );

  claude
    .command("env")
    .description("print the command that points this shell at a profile")
    .argument("<name>", "profile name")
    .option("--shell <shell>", "bash, zsh, fish, pwsh or cmd")
    .action(
      action(async (name: string, options: { shell?: string }) => {
        const { getProfile, loadProfiles, storeHome } = await import("../claude/store");
        const { envCommand } = await import("../claude/ops");
        const shell = options.shell ?? (process.platform === "win32" ? "pwsh" : "bash");
        if (!["bash", "zsh", "fish", "pwsh", "cmd"].includes(shell)) {
          throw new Error(`Unknown shell "${shell}" (use bash, zsh, fish, pwsh or cmd)`);
        }
        const profile = getProfile(loadProfiles(storeHome()), name);
        console.log(envCommand(profile, shell as "bash"));
      }),
    );

  claude
    .command("backup")
    .description("copy the store to a folder (mcp.json may hold API keys: keep it private)")
    .option("-o, --out <dir>", "target folder (default ~/.dummie/claude-backup-<time>)")
    .action(
      action(async (options: { out?: string }) => {
        const { ops, ctx } = await load();
        console.log(`Backed up the store to ${ops.backupStore(ctx, options.out)}`);
      }),
    );
}

interface ReportInput {
  applied: { profile: string; summary: string }[];
  failed: { profile: string; summary: string; error: string }[];
  warnings: string[];
  backups: string[];
}

function report(res: ReportInput, dryRun: boolean): void {
  if (res.applied.length === 0 && res.failed.length === 0) console.log("Everything is in sync.");
  let last = "";
  for (const a of res.applied) {
    if (a.profile !== last) {
      console.log(`${a.profile}:`);
      last = a.profile;
    }
    console.log(`  ${dryRun ? "would " : ""}${a.summary}`);
  }
  for (const w of res.warnings) console.warn(`Warning: ${w}`);
  for (const f of res.failed) console.error(`Failed: ${f.profile}: ${f.summary}: ${f.error}`);
  if (res.failed.length > 0) {
    console.error("Fix the cause and run `dummie claude apply` again.");
    process.exitCode = 1;
  }
  if (res.backups.length > 0) console.log(`Replaced files were saved in ${res.backups.join(", ")}`);
  if (!dryRun && res.applied.some((a) => a.summary.includes("MCP servers"))) {
    console.log("Restart open Claude Code sessions of these profiles to pick up the changes.");
  }
}
