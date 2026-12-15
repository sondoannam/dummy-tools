import { getVersion, isStandalone } from "../../version";
import type { Methods } from "../protocol";
import { PROTOCOL_VERSION } from "../protocol";
import type { RpcModule } from "../server";

/** One watcher per core process, however often a window asks. */
let watcher: import("../../claude/watch").Watcher | undefined;

export const methods: RpcModule["methods"] = {
  "app.hello": (): Methods["app.hello"]["result"] => ({
    protocol: PROTOCOL_VERSION,
    core: getVersion(),
    standalone: isStandalone(),
    platform: process.platform,
  }),

  "app.installShim": async (): Promise<Methods["app.installShim"]["result"]> => {
    const { writeShim } = await import("../../claude/usage");
    const { storeHome } = await import("../../claude/store");
    return { path: writeShim(storeHome()) };
  },

  "app.watch": async (_p, call): Promise<Methods["app.watch"]["result"]> => {
    if (!watcher) {
      const { watchClaude } = await import("../../claude/watch");
      const { storeHome } = await import("../../claude/store");
      const w = watchClaude(storeHome(), (area) => call.notify("changed", { area }));
      watcher = w;
      call.onClose(() => {
        w.close();
        if (watcher === w) watcher = undefined;
      });
    }
    return { watching: watcher.watching().length };
  },
};
