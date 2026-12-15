import { basename } from "node:path";
import type { Command } from "commander";

/** Load the profile-sync code only when a `dummie claude` command runs. */
async function load() {
  const ops = await import("../claude/ops");
  const { realClaudeCli } = await import("../claude/cli");
  const ctx = { home: ops.storeHome(), cli: realClaudeCli(), log: console.log };
  return { ops, ctx };
}

/** All of stdin, or "" at a terminal; gives up after two seconds. */
function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return Promise.resolve("");
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    const done = () => {
      clearTimeout(timer);
      process.stdin.removeAllListeners("data");
      process.stdin.pause();
      resolve(Buffer.concat(chunks).toString("utf8"));
    };
    const timer = setTimeout(done, 2000);
    process.stdin.on("data", (c: Buffer) => chunks.push(c));
    process.stdin.on("end", done);
    process.stdin.on("error", done);
  });
}

/** Run an action and turn thrown errors into a message and exit code 1. */
function action<A extends unknown[]>(fn: (...args: A) => Promise<void> | void) {
  return async (...args: A) => {
    try {
      await fn(...args);
    } catch (error) {
      const { describeError } = await import("../output");
      console.error(`Error: ${describeError(error)}`);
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
When one account hits its limit, quit and run \`dummie claude continue <other>\`
to carry on with the newest conversation in this folder (Claude Code copies it).`,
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
        if (options.apply && ops.hasStoreContent(ctx)) {
          await report(ops.apply(ctx, [name]), false);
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
        await report(res, !!options.dryRun);
      }),
    );

  claude
    .command("share")
    .description("choose what a profile takes from the store; without options, list it")
    .argument("<profile>", "profile name")
    .option("--skip <items...>", "keep an own copy of these (e.g. skills/foo, mcp, agents)")
    .option("--include <items...>", "share these from the store again")
    .addHelpText(
      "after",
      `
Items: CLAUDE.md, keybindings.json, agents, commands, output-styles, hooks, rules,
settings, skills/<name>, mcp/<server>, plugins/<id>. The groups skills, mcp and
plugins stand for all their entries. An item a profile stops sharing becomes its
own copy on the next apply; nothing is deleted.`,
    )
    .action(
      action(async (name: string, options: { skip?: string[]; include?: string[] }) => {
        const { ops, ctx } = await load();
        for (const id of options.skip ?? []) ops.setShare(ctx, name, id, false);
        for (const id of options.include ?? []) ops.setShare(ctx, name, id, true);
        const { setupMatrix } = await import("../claude/setup");
        const words = {
          shared: "shared",
          local: "own copy",
          differs: "differs",
          missing: "not there",
        };
        const items = setupMatrix(ctx).items;
        if (items.length === 0)
          console.log("The store is empty: run `dummie claude capture` first.");
        for (const item of items) {
          const cell = item.cells[name] ?? "missing";
          console.log(`  ${item.id.padEnd(28)} ${words[cell]}`);
        }
        if (options.skip?.length || options.include?.length) {
          console.log(`Next: \`dummie claude apply ${name}\` to make the profile follow it.`);
        }
      }),
    );

  claude
    .command("usage")
    .description("show each profile's last seen usage; --on or --off records it for a profile")
    .argument("[profile]", "profile to turn usage tracking on or off for")
    .option("--on", "send the profile's status line through dummie to record usage")
    .option("--off", "put back the status line the profile had")
    .addHelpText(
      "after",
      `
Claude Code tells its status line command the 5-hour and weekly limits of Pro,
Max and Ultra accounts. With --on, the profile's status line runs
\`dummie claude statusline\`, which records them and then runs the status line the
profile had, so it looks the same. No login or token is read.`,
    )
    .action(
      action(async (name: string | undefined, options: { on?: boolean; off?: boolean }) => {
        if (options.on && options.off) throw new Error("Choose --on or --off, not both");
        const { ops, ctx } = await load();
        if (options.on || options.off) {
          if (!name) throw new Error("Name the profile: `dummie claude usage <profile> --on`");
          const res = ops.setUsageTracking(ctx, name, !!options.on);
          console.log(
            res.tracking
              ? `Recording usage for "${name}": its status line now runs ${res.shim} first.`
              : `Stopped recording usage for "${name}"; its status line is back as it was.`,
          );
          console.log(`Changed ${res.settings}.`);
          return;
        }
        const { readUsage } = await import("../claude/usage");
        const { loadProfiles } = await import("../claude/store");
        const views = readUsage(ctx.home, loadProfiles(ctx.home));
        const when = (iso: string) => (iso ? new Date(iso).toLocaleString() : "unknown");
        for (const u of views.filter((v) => !name || v.profile === name)) {
          const head = `${u.profile}${u.tracking ? "" : " (not tracked: --on to start)"}`;
          console.log(head);
          if (!u.seen) {
            console.log("    no usage seen yet");
            continue;
          }
          const line = (label: string, w: typeof u.fiveHour) =>
            console.log(
              `    ${label} ${w ? `${Math.round(w.used)}%, resets ${when(w.resets)}` : "unknown"}`,
            );
          line("5-hour:", u.fiveHour);
          line("weekly:", u.week);
          console.log(`    seen ${when(u.seen)}`);
        }
      }),
    );

  claude
    .command("statusline")
    .description("status line command for Claude Code: records usage, then runs yours")
    .action(async () => {
      // Never fail: Claude Code would show an error where the status line goes
      try {
        const { runStatusline } = await import("../claude/usage");
        process.stdout.write(runStatusline(await readStdin()));
      } catch {
        // nothing to print
      }
    });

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
        if (!ops.hasStoreContent(ctx)) {
          console.log("The store is empty: run `dummie claude capture` first.");
        }
        const { legacyLeftovers } = await import("../claude/store");
        const legacy = legacyLeftovers(ctx.home);
        if (legacy.length > 0) {
          console.warn(
            `Warning: dummie 2.1 or older wrote ${legacy.join(", ")} in ${ctx.home}. ` +
              "This version does not use them: update dummie wherever it is installed.",
          );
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
        const { getProfile, loadProfiles, storeHome } = await import("../claude/store");
        const profile = getProfile(loadProfiles(storeHome()), name);
        // `dummie claude run alt -- --resume`: the separator is not for claude
        await launch(profile, args[0] === "--" ? args.slice(1) : args);
      }),
    );

  claude
    .command("sessions")
    .description("list saved conversations of every profile for this directory")
    .option("-p, --profile <name>", "only this profile")
    .option("-a, --all", "every directory, not only the current one")
    .option("-n, --limit <n>", "show at most n", "20")
    .option("--json", "print JSON")
    .action(
      action(
        async (options: { profile?: string; all?: boolean; limit: string; json?: boolean }) => {
          const { loadProfiles, storeHome } = await import("../claude/store");
          const { listSessions, ago } = await import("../claude/sessions");
          const data = loadProfiles(storeHome());
          const names = options.profile ? [options.profile] : Object.keys(data.profiles);
          if (!/^\d+$/.test(options.limit) || Number(options.limit) < 1) {
            throw new Error("--limit takes a whole number of 1 or more");
          }
          const limit = Number(options.limit);
          const list = listSessions(data, names, options.all ? {} : { cwd: process.cwd() }).slice(
            0,
            limit,
          );
          if (options.json) {
            console.log(JSON.stringify(list, null, 2));
            return;
          }
          if (list.length === 0) {
            console.log(
              options.all
                ? "No saved conversations."
                : "No saved conversations for this directory (try --all).",
            );
            return;
          }
          for (const s of list) {
            const where = options.all && s.cwd ? `  ${s.cwd}` : "";
            const branch = s.branch ? `  [${s.branch}]` : "";
            const open = s.open ? "  (open)" : "";
            console.log(
              `${s.profile}  ${s.id.slice(0, 8)}  ${ago(s.updated)}${branch}${open}${where}`,
            );
            console.log(`    ${s.title}`);
          }
          console.log("Continue one in another profile: dummie claude continue <profile> [id]");
        },
      ),
    );

  claude
    .command("continue")
    .description("continue a conversation from another profile (Claude Code copies it)")
    .argument("<profile>", "profile to continue in")
    .argument("[session]", "conversation id or its first characters (default: newest here)")
    .argument("[args...]", "arguments for claude, after --")
    .option("-f, --from <profile>", "take it from this profile (default: any other)")
    .option("--dry-run", "only print what would run")
    .action(
      action(
        async (
          target: string,
          session: string | undefined,
          rest: string[],
          options: { from?: string; dryRun?: boolean },
        ) => {
          const { getProfile, loadProfiles, storeHome } = await import("../claude/store");
          const { planContinue, ago } = await import("../claude/sessions");
          const { notice } = await import("../output");
          // Everything after `--` is for claude, even when it looks like a session id:
          // the id is the second operand before the separator, if there is one
          const argv = process.argv;
          const sep = argv.indexOf("--");
          const extra = sep >= 0 ? argv.slice(sep + 1) : rest;
          const id = sep >= 0 ? operandsBefore(argv.slice(0, sep))[1] : session;
          const data = loadProfiles(storeHome());
          const plan = planContinue(data, target, {
            from: options.from,
            session: id,
            cwd: process.cwd(),
            extra,
          });
          const s = plan.session;
          notice(
            `Continuing "${s.title}" (${s.id.slice(0, 8)}, ${ago(s.updated)}) from ${s.profile} in ${target}.`,
          );
          notice(`The original stays as it is in ${s.profile}; ${target} gets its own copy.`);
          if (s.open) {
            notice(`It is still open in ${s.profile}: the copy has what was saved up to now.`);
          }
          notice(
            `The first reply sends the whole conversation again on ${target}'s usage, and Claude's earlier reasoning from the other account is not carried over.`,
          );
          if (plan.cwd !== process.cwd()) notice(`Starting in ${plan.cwd}.`);
          if (options.dryRun) {
            console.log(`claude ${plan.args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ")}`);
            return;
          }
          await launch(getProfile(data, target), plan.args, plan.cwd);
        },
      ),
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
    .command("backups")
    .description("list the backups apply, capture and restore kept")
    .option("--json", "print JSON")
    .action(
      action(async (options: { json?: boolean }) => {
        const { ops, ctx } = await load();
        const list = ops.listBackups(ctx);
        if (options.json) {
          console.log(JSON.stringify(list, null, 2));
          return;
        }
        if (list.length === 0) {
          console.log("No backups yet.");
          return;
        }
        for (const b of list) {
          const what =
            b.kind === "apply"
              ? `apply to ${b.profile} (${b.changes} change(s))`
              : b.kind === "store"
                ? `store before ${b.label}`
                : b.kind === "safety"
                  ? "what a restore replaced"
                  : "older backup";
          console.log(`${b.id}  ${what}${b.restorable ? "" : "  (not restorable)"}`);
        }
        console.log("Undo one with: dummie claude restore <id>");
      }),
    );

  claude
    .command("restore")
    .description("put a backup back (what it replaces is kept in a new backup)")
    .argument("<id>", "backup id from `dummie claude backups`")
    .action(
      action(async (id: string) => {
        const { ops, ctx } = await load();
        const res = ops.restoreBackup(ctx, id);
        for (const r of res.restored) console.log(`  restored ${r}`);
        for (const r of res.removed) console.log(`  removed ${r}`);
        for (const l of res.left) console.warn(`  left ${l.item}: ${l.reason}`);
        if (res.restored.length + res.removed.length === 0) console.log("Nothing to put back.");
        if (res.safety) console.log(`What was there before is kept in ${res.safety}`);
      }),
    );

  claude
    .command("unlock")
    .description("clear the store lock left by a dummie that stopped while writing")
    .option("--force", "clear it even though its process is still running")
    .action(
      action(async (options: { force?: boolean }) => {
        const { unlock } = await import("../claude/lock");
        const { storeHome } = await import("../claude/store");
        const res = unlock(storeHome(), !!options.force);
        console.log(
          res.removed
            ? `Cleared the lock held by "${res.removed.command}" (pid ${res.removed.pid}).`
            : "The store is not locked.",
        );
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

/** Operands of `claude continue` in argv before `--`: options and their values left out. */
function operandsBefore(argv: string[]): string[] {
  const start = argv.indexOf("continue");
  const out: string[] = [];
  for (let i = start + 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-f" || arg === "--from") i++;
    else if (!arg.startsWith("-")) out.push(arg);
  }
  return out;
}

/** Start the real claude with a profile; this process exits with claude's exit code. */
async function launch(
  profile: import("../claude/store").Profile,
  args: string[],
  cwd?: string,
): Promise<void> {
  const { profileEnv } = await import("../claude/store");
  const { findExecutable, spawnArgs } = await import("../claude/cli");
  const { spawn } = await import("node:child_process");
  const bin = findExecutable("claude");
  if (!bin) throw new Error("The claude CLI was not found on PATH");
  const spec = spawnArgs(bin, args);
  const child = spawn(spec.command, spec.args, {
    cwd,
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
}

interface ReportInput {
  applied: { profile: string; summary: string }[];
  failed: { profile: string; summary: string; error: string }[];
  warnings: string[];
  backups: string[];
}

async function report(res: ReportInput, dryRun: boolean): Promise<void> {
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
  if (res.backups.length > 0) {
    console.log(`Backup kept: ${res.backups.map((b) => basename(b)).join(", ")}`);
    console.log("Undo with `dummie claude restore <id>`.");
  }
  if (!dryRun && res.applied.some((a) => a.summary.includes("MCP servers"))) {
    console.log("Restart open Claude Code sessions of these profiles to pick up the changes.");
  }
}
