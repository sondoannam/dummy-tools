import type { Notifications } from "@core/rpc/protocol";
import type { QueryClient } from "@tanstack/react-query";
import { getBridge, type MethodName, rpc } from "./rpc";

type Area = Notifications["changed"]["area"];

/** The reads that depend on each area the core watches. */
export const REFRESH: Record<Area, MethodName[]> = {
  store: [
    "claude.store",
    "claude.status",
    "claude.plan",
    "claude.setup.matrix",
    "claude.backups.list",
    "claude.profiles.list",
    "claude.profiles.extra",
  ],
  profiles: [
    "claude.status",
    "claude.plan",
    "claude.setup.matrix",
    "claude.profiles.extra",
    "usage.list",
  ],
  sessions: ["claude.sessions.list", "claude.sessions.detail"],
  usage: ["usage.list"],
};

/**
 * Ask the core to watch the files behind the app and load the affected reads again
 * when it says something changed, so an edit made in a terminal shows up here too.
 * Returns a function that stops listening.
 */
export async function followChanges(client: QueryClient): Promise<() => void> {
  const bridge = await getBridge();
  const stop = bridge.onNotification((method, params) => {
    if (method !== "changed") return;
    const area = (params as { area?: Area } | undefined)?.area;
    const methods = area ? REFRESH[area] : undefined;
    for (const m of methods ?? []) void client.invalidateQueries({ queryKey: [m] });
  });
  const watch = async () => {
    try {
      await rpc("app.watch", {});
    } catch {
      // An older core cannot watch; the screens still refresh on focus and after changes
    }
  };
  // A core that started again watches nothing and may have missed changes
  const stopRestart = bridge.onCoreRestart?.(() => {
    void watch();
    void client.invalidateQueries();
  });
  await watch();
  return () => {
    stop();
    stopRestart?.();
  };
}
