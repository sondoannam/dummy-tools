import { realClaudeCli } from "../../claude/cli";
import { setUsageTracking } from "../../claude/ops";
import { loadProfiles, storeHome } from "../../claude/store";
import { readUsage } from "../../claude/usage";
import type { Methods } from "../protocol";
import { params, type RpcModule } from "../server";

type Result<M extends keyof Methods> = Methods[M]["result"];

export const methods: RpcModule["methods"] = {
  "usage.list": (): Result<"usage.list"> => {
    const home = storeHome();
    return { usage: readUsage(home, loadProfiles(home)) };
  },

  "usage.track": (raw, call): Result<"usage.track"> => {
    const p = params.object(raw);
    const ctx = {
      home: storeHome(),
      cli: realClaudeCli(),
      log: (message: string) => call.notify("log", { message, request: call.id }),
    };
    const res = setUsageTracking(ctx, params.string(p, "profile"), params.bool(p, "on"));
    return { tracking: res.tracking, settings: res.settings };
  },
};
