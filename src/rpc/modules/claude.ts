import * as path from "node:path";
import { realClaudeCli } from "../../claude/cli";
import { connectorsByProfile, realMcpLister } from "../../claude/connectors";
import * as ops from "../../claude/ops";
import { listSessions, sessionDetail } from "../../claude/sessions";
import { accountOf, setupMatrix } from "../../claude/setup";
import {
  getProfile,
  legacyLeftovers,
  loadProfiles,
  type Profile,
  storeHome,
} from "../../claude/store";
import {
  type ApplyView,
  ErrorCode,
  type Methods,
  type ProfileExtraView,
  type ProfileView,
} from "../protocol";
import { type CallContext, params, RpcError, type RpcModule } from "../server";

const SHELLS: ops.Shell[] = ["bash", "zsh", "fish", "pwsh", "cmd"];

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

const extra = (name: string, p: Profile): ProfileExtraView => {
  const out: ProfileExtraView = { name };
  if (p.label) out.label = p.label;
  const account = accountOf(p);
  if (account) out.account = account;
  return out;
};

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

  "claude.profiles.extra": (): Result<"claude.profiles.extra"> => {
    const data = loadProfiles(storeHome());
    return {
      profiles: Object.entries(data.profiles).map(([name, p]) => extra(name, p)),
    };
  },

  "claude.profiles.label": (raw, call): Result<"claude.profiles.label"> => {
    const p = params.object(raw);
    const name = params.string(p, "name");
    const label = params.string(p, "label", true);
    return { profile: extra(name, ops.setLabel(context(call), name, label)) };
  },

  "claude.env": (raw): Result<"claude.env"> => {
    const p = params.object(raw);
    const name = params.string(p, "profile");
    const shell = params.optString(p, "shell") ?? (process.platform === "win32" ? "pwsh" : "bash");
    if (!SHELLS.includes(shell as ops.Shell)) {
      throw new RpcError(ErrorCode.InvalidParams, `"shell" must be one of ${SHELLS.join(", ")}`);
    }
    const profile = getProfile(loadProfiles(storeHome()), name);
    return { command: ops.envCommand(profile, shell as ops.Shell), shell };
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
    const search = params.optString(p, "search");
    const offset = params.optInt(p, "offset", 0) ?? 0;
    const limit = params.optInt(p, "limit", 1) ?? 50;
    const all = listSessions(data, names, { cwd, search });
    return {
      total: all.length,
      sessions: all.slice(offset, offset + limit).map((s) => ({
        ...s,
        updated: s.updated.toISOString(),
      })),
    };
  },

  "claude.sessions.detail": (raw): Result<"claude.sessions.detail"> => {
    const p = params.object(raw);
    return sessionDetail(
      loadProfiles(storeHome()),
      params.string(p, "profile"),
      params.string(p, "id"),
    );
  },

  "claude.backups.list": (_p, call): Result<"claude.backups.list"> => ({
    backups: ops.listBackups(context(call)),
  }),

  "claude.setup.matrix": (_p, call): Result<"claude.setup.matrix"> => setupMatrix(context(call)),

  "claude.setup.toggle": (raw, call): Result<"claude.setup.toggle"> => {
    const p = params.object(raw);
    const ctx = context(call);
    ops.setShare(
      ctx,
      params.string(p, "profile"),
      params.string(p, "item"),
      params.bool(p, "share"),
    );
    return setupMatrix(ctx);
  },

  "claude.setup.connectors": async (): Promise<Result<"claude.setup.connectors">> => ({
    profiles: await connectorsByProfile(storeHome(), realMcpLister()),
  }),

  "claude.backups.restore": (raw, call): Result<"claude.backups.restore"> => {
    const id = params.string(params.object(raw), "id");
    const res = ops.restoreBackup(context(call), id);
    return { ...res, safety: res.safety ? path.basename(res.safety) : undefined };
  },
};
