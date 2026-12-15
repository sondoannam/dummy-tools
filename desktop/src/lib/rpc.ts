import type { Methods } from "@core/rpc/protocol";
import type { PlannedMethods } from "./planned";

/**
 * The one place that talks to the core. In the Tauri app it forwards each call to
 * the `dummie rpc` sidecar; in a browser (`npm run dev:web`, tests, the prototype)
 * it answers from fixtures, so every screen can be built without the app.
 */

export type AllMethods = Methods & PlannedMethods;
export type MethodName = keyof AllMethods;
export type Params<M extends MethodName> = AllMethods[M]["params"];
export type Result<M extends MethodName> = AllMethods[M]["result"];

/** Codes the app handles itself; the rest come from the core's protocol. */
export const ShellError = {
  MethodNotFound: -32601,
  Internal: -32603,
  /** The Rust shell could not reach the core: it is starting or starting again. */
  CoreUnavailable: -32099,
} as const;

/** A refusal from the core: `code` is one of the protocol's error codes. */
export class RpcFailure extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = "RpcFailure";
  }
}

export interface Bridge {
  kind: "tauri" | "fixtures";
  call(method: string, params: unknown): Promise<unknown>;
  /** Log lines and change events from the core. Returns a function that stops listening. */
  onNotification(fn: (method: string, params: unknown) => void): () => void;
  /** Runs each time the core comes back after it stopped; it remembers nothing from before. */
  onCoreRestart?(fn: () => void): () => void;
}

export const inTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function tauriBridge(): Promise<Bridge> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  return {
    kind: "tauri",
    async call(method, params) {
      try {
        return await invoke("rpc", { method, params });
      } catch (error) {
        const e = error as { code?: number; message?: string } | string;
        if (typeof e === "object" && typeof e.code === "number") {
          throw new RpcFailure(e.code, e.message ?? "The core refused the request");
        }
        throw new RpcFailure(
          ShellError.Internal,
          typeof e === "string" ? e : "The core did not answer",
        );
      }
    },
    onNotification(fn) {
      const stop = listen<{ method: string; params: unknown }>("rpc://notification", (event) =>
        fn(event.payload.method, event.payload.params),
      );
      return () => {
        void stop.then((unlisten) => unlisten());
      };
    },
    onCoreRestart(fn) {
      let down = false;
      const stop = listen<{ state: string }>("core://status", (event) => {
        if (event.payload.state === "restarting") down = true;
        else if (event.payload.state === "running" && down) {
          down = false;
          fn();
        }
      });
      return () => {
        void stop.then((unlisten) => unlisten());
      };
    },
  };
}

let bridge: Promise<Bridge> | undefined;

export function getBridge(): Promise<Bridge> {
  bridge ??= inTauri() ? tauriBridge() : import("./fixtures").then((m) => m.fixtureBridge());
  return bridge;
}

/** Use a bridge of your own (tests). */
export function setBridge(next: Bridge): void {
  bridge = Promise.resolve(next);
}

export async function rpc<M extends MethodName>(method: M, params: Params<M>): Promise<Result<M>> {
  return (await getBridge()).call(method, params) as Promise<Result<M>>;
}
