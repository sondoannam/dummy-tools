import * as path from "node:path";
import { realClaudeCli } from "../../claude/cli";
import * as ops from "../../claude/ops";
import { listSessions } from "../../claude/sessions";
import { legacyLeftovers, loadProfiles, type Profile, storeHome } from "../../claude/store";
import type { ApplyView, Methods, ProfileView } from "../protocol";
import { type CallContext, params, type RpcModule } from "../server";

type Result<M extends keyof Methods> = Methods[M]["result"];

/** The core's context for one call: its log lines go to the client as notifications. */
function context(call: CallContext): ops.Context {
  return {
    home: storeHome(),
    cli: realClaudeCli(),
    log: (message) => call.notify("log", { message, request: call.id }),
  };
}

const view = (name: string, p: Profile): ProfileView => ({
  name,
  dir: p.dir,
  default: !!p.default,
});

function applyView(res: ops.ApplyResult): ApplyView {
  return {
    applied: res.applied.map((a) => ({ profile: a.profile, summary: a.summary })),
    failed: res.failed,
    warnings: res.warnings,
    backups: res.backups.map((b) => path.basename(b)),
  };
}

function targets(ctx: ops.Context, names: string[] | undefined): string[] {
  return names && names.length > 0 ? names : Object.keys(loadProfiles(ctx.home).profiles);
}

export const methods: RpcModule["methods"] = {
  "claude.store": (_p, call): Result<"claude.store"> => {
    const ctx = context(call);
    return {
      root: ctx.home,
      hasContent: ops.hasStoreContent(ctx),
      legacy: legacyLeftovers(ctx.home),
    };
  },

  "claude.profiles.list": (): Result<"claude.profiles.list"> => {
    const data = loadProfiles(storeHome());
    return { profiles: Object.entries(data.profiles).map(([n, p]) => view(n, p)) };
  },

  "claude.profiles.add": (raw, call): Result<"claude.profiles.add"> => {
    const p = params.object(raw);
    const name = params.string(p, "name");
    const dir = params.optString(p, "dir");
    const doApply = params.optBool(p, "apply") ?? true;
    const ctx = context(call);
    const profile = ops.addProfile(ctx, name, dir);
    const result: Result<"claude.profiles.add"> = { profile: view(name, profile) };
    if (doApply && ops.hasStoreContent(ctx)) result.apply = applyView(ops.apply(ctx, [name]));
    return result;
  },

  "claude.profiles.remove": (raw, call): Result<"claude.profiles.remove"> => {
    const name = params.string(params.object(raw), "name");
    return { profile: view(name, ops.removeProfile(context(call), name)) };
  },

  "claude.status": (_p, call): Result<"claude.status"> => ({
    profiles: ops.status(context(call)).map((s) => ({
      ...view(s.name, s.profile),
      exists: s.exists,
      loggedIn: s.loggedIn,
      pending: s.pending,
    })),
  }),

  "claude.capture": (raw, call): Result<"claude.capture"> => {
    const from = params.optString(params.object(raw), "from");
    return ops.capture(context(call), from);
  },

  "claude.plan": (raw, call): Result<"claude.plan"> => {
    const p = params.object(raw);
    const ctx = context(call);
    const names = targets(ctx, params.optStrings(p, "profiles"));
    const plugins = params.optBool(p, "plugins");
    return applyView(ops.apply(ctx, names, { dryRun: true, plugins }));
  },

  "claude.apply": (raw, call): Result<"claude.apply"> => {
    const p = params.object(raw);
    const ctx = context(call);
    const names = targets(ctx, params.optStrings(p, "profiles"));
    const plugins = params.optBool(p, "plugins");
    return applyView(ops.apply(ctx, names, { plugins }));
  },

  "claude.sessions.list": (raw): Result<"claude.sessions.list"> => {
    const p = params.object(raw);
    const data = loadProfiles(storeHome());
    const names = params.optStrings(p, "profiles") ?? Object.keys(data.profiles);
    const cwd = params.optString(p, "cwd");
    const offset = params.optInt(p, "offset", 0) ?? 0;
    const limit = params.optInt(p, "limit", 1) ?? 50;
    const all = listSessions(data, names, cwd ? { cwd } : {});
    return {
      total: all.length,
      sessions: all.slice(offset, offset + limit).map((s) => ({
        ...s,
        updated: s.updated.toISOString(),
      })),
    };
  },

  "claude.backups.list": (_p, call): Result<"claude.backups.list"> => ({
    backups: ops.listBackups(context(call)),
  }),

  "claude.backups.restore": (raw, call): Result<"claude.backups.restore"> => {
    const id = params.string(params.object(raw), "id");
    const res = ops.restoreBackup(context(call), id);
    return { ...res, safety: res.safety ? path.basename(res.safety) : undefined };
  },
};
