import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { followChanges, REFRESH } from "@/lib/live";
import { setBridge } from "@/lib/rpc";

describe("followChanges", () => {
  it("asks the core to watch and reloads the reads of the area that changed", async () => {
    const calls: string[] = [];
    let send: (method: string, params: unknown) => void = () => {};
    let stopped = false;
    setBridge({
      kind: "fixtures",
      call: async (method) => {
        calls.push(method);
        return { watching: 3 };
      },
      onNotification: (fn) => {
        send = fn;
        return () => {
          stopped = true;
        };
      },
    });
    const client = new QueryClient();
    for (const key of ["claude.sessions.list", "claude.setup.matrix", "claude.store"]) {
      client.setQueryData([key, {}], { ok: true });
    }
    const stale = (key: string) => client.getQueryState([key, {}])?.isInvalidated;

    const stop = await followChanges(client);
    expect(calls).toEqual(["app.watch"]);

    send("log", { message: "nothing to do with files" });
    send("changed", { area: "sessions" });
    expect(stale("claude.sessions.list")).toBe(true);
    expect(stale("claude.setup.matrix")).toBe(false);

    send("changed", { area: "profiles" });
    expect(stale("claude.setup.matrix")).toBe(true);
    expect(stale("claude.store")).toBe(false);
    expect(REFRESH.store).toContain("claude.store");

    stop();
    expect(stopped).toBe(true);
  });

  it("watches again and reloads everything after the core starts again", async () => {
    const calls: string[] = [];
    let restart = () => {};
    setBridge({
      kind: "tauri",
      call: async (method) => {
        calls.push(method);
        return { watching: 1 };
      },
      onNotification: () => () => {},
      onCoreRestart: (fn) => {
        restart = fn;
        return () => {};
      },
    });
    const client = new QueryClient();
    client.setQueryData(["claude.status", {}], { ok: true });
    await followChanges(client);
    restart();
    await vi.waitFor(() => expect(calls).toEqual(["app.watch", "app.watch"]));
    expect(client.getQueryState(["claude.status", {}])?.isInvalidated).toBe(true);
  });

  it("keeps working when the core cannot watch", async () => {
    setBridge({
      kind: "fixtures",
      call: async () => {
        throw new Error("Method not found");
      },
      onNotification: () => () => {},
    });
    await expect(followChanges(new QueryClient())).resolves.toBeTypeOf("function");
  });
});
