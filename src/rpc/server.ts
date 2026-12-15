import * as readline from "node:readline";
import { ErrorCode } from "./protocol";

/**
 * `dummie rpc`: JSON-RPC 2.0 over stdio, one message per line. Methods live in
 * modules under ./modules, loaded on first use like the CLI's commands
 * (decision 0001). The server never writes anything to stdout but protocol lines.
 */

export type RequestId = number | string;

export interface CallContext {
  /** Aborted when the client sends `$/cancel` for this request. */
  signal: AbortSignal;
  /** Send a notification to the client. */
  notify: (method: string, params: unknown) => void;
  /** Run `fn` once the client has gone (stdin closed), e.g. to stop watching files. */
  onClose: (fn: () => void) => void;
  id: RequestId;
}

export type Handler = (params: unknown, call: CallContext) => unknown;

export interface RpcModule {
  methods: Record<string, Handler>;
}

/** An error whose code and message go to the client as they are. */
export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

const MODULES: Record<string, () => Promise<RpcModule>> = {
  app: () => import("./modules/app"),
  claude: () => import("./modules/claude"),
  strucview: () => import("./modules/strucview"),
  usage: () => import("./modules/usage"),
};

interface Request {
  jsonrpc: "2.0";
  id?: RequestId;
  method: string;
  params?: unknown;
}

export interface ServeOptions {
  /** Replace the module table (tests). */
  modules?: Record<string, () => Promise<RpcModule>>;
}

/** Serve until `input` ends and every request has been answered. */
export function serve(
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
  options: ServeOptions = {},
): Promise<void> {
  const modules = options.modules ?? MODULES;
  const loaded = new Map<string, Promise<RpcModule>>();
  const running = new Map<RequestId, AbortController>();
  const pending = new Set<Promise<void>>();
  const closers = new Set<() => void>();
  let ended = false;

  const send = (message: unknown) => {
    if (ended) return;
    output.write(`${JSON.stringify(message)}\n`);
  };
  const reply = (id: RequestId | null, result: unknown) => send({ jsonrpc: "2.0", id, result });
  const fail = (id: RequestId | null, code: number, message: string, data?: unknown) =>
    send({
      jsonrpc: "2.0",
      id,
      error: data === undefined ? { code, message } : { code, message, data },
    });

  const findHandler = async (method: string): Promise<Handler | undefined> => {
    const dot = method.indexOf(".");
    const prefix = dot > 0 ? method.slice(0, dot) : "";
    const load = Object.hasOwn(modules, prefix) ? modules[prefix] : undefined;
    if (!load) return undefined;
    let mod = loaded.get(prefix);
    if (!mod) {
      mod = load();
      loaded.set(prefix, mod);
    }
    const { methods } = await mod;
    return Object.hasOwn(methods, method) ? methods[method] : undefined;
  };

  const handle = async (request: Request) => {
    const id = request.id as RequestId;
    const controller = new AbortController();
    running.set(id, controller);
    try {
      // Let a `$/cancel` that arrived with this request be read before it runs
      await new Promise((resolve) => setImmediate(resolve));
      if (controller.signal.aborted) {
        fail(id, ErrorCode.Cancelled, "Cancelled");
        return;
      }
      const handler = await findHandler(request.method);
      if (!handler) {
        fail(id, ErrorCode.MethodNotFound, `Unknown method "${request.method}"`);
        return;
      }
      const params = request.params ?? {};
      const result = await handler(params, {
        id,
        signal: controller.signal,
        notify: (method, p) => send({ jsonrpc: "2.0", method, params: p }),
        onClose: (fn) => closers.add(fn),
      });
      reply(id, result ?? null);
    } catch (error) {
      const { code, message, data } = toRpcError(error);
      fail(id, code, message, data);
    } finally {
      running.delete(id);
    }
  };

  const onLine = (line: string) => {
    if (line.trim() === "") return;
    let request: Request;
    try {
      request = JSON.parse(line);
    } catch {
      fail(null, ErrorCode.ParseError, "Not valid JSON");
      return;
    }
    const valid =
      request !== null &&
      typeof request === "object" &&
      !Array.isArray(request) &&
      request.jsonrpc === "2.0" &&
      typeof request.method === "string" &&
      (request.params === undefined ||
        (typeof request.params === "object" && request.params !== null)) &&
      (request.id === undefined ||
        typeof request.id === "number" ||
        typeof request.id === "string");
    if (!valid) {
      const id = isId(request?.id) ? request.id : null;
      fail(id, ErrorCode.InvalidRequest, "Not a JSON-RPC 2.0 request (batches are not supported)");
      return;
    }
    if (request.id === undefined) {
      // Notifications from the client: only cancellation is understood
      if (request.method === "$/cancel") {
        const target = (request.params as { id?: unknown }).id;
        if (isId(target)) running.get(target)?.abort();
      }
      return;
    }
    if (running.has(request.id)) {
      fail(request.id, ErrorCode.InvalidRequest, `Request id ${request.id} is already in use`);
      return;
    }
    const job = handle(request);
    pending.add(job);
    job.finally(() => pending.delete(job));
  };

  return new Promise((resolve) => {
    const rl = readline.createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
    rl.on("line", onLine);
    rl.on("close", async () => {
      while (pending.size > 0) await Promise.all([...pending]);
      ended = true;
      for (const fn of closers) {
        try {
          fn();
        } catch {
          // cleanup that fails cannot be reported to a client that has gone
        }
      }
      resolve();
    });
  });
}

function isId(value: unknown): value is RequestId {
  return typeof value === "number" || typeof value === "string";
}

const STORE_CODES: Record<string, number> = {
  STORE_LOCKED: ErrorCode.StoreLocked,
  STORE_READ_ONLY: ErrorCode.StoreReadOnly,
  NOT_FOUND: ErrorCode.NotFound,
  NOT_RESTORABLE: ErrorCode.NotRestorable,
};

function toRpcError(error: unknown): { code: number; message: string; data?: unknown } {
  if (error instanceof RpcError)
    return { code: error.code, message: error.message, data: error.data };
  if (error instanceof Error) {
    const storeCode = (error as { code?: unknown }).code;
    if (error.name === "StoreError" && typeof storeCode === "string" && storeCode in STORE_CODES) {
      return { code: STORE_CODES[storeCode], message: error.message };
    }
    // Core errors are written for the user (the CLI prints them as they are)
    return { code: ErrorCode.Failed, message: error.message };
  }
  return { code: ErrorCode.Internal, message: "Internal error" };
}

/** Helpers for handlers: read and check params at the boundary. */
export const params = {
  object(value: unknown): Record<string, unknown> {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new RpcError(ErrorCode.InvalidParams, "params must be an object");
    }
    return value as Record<string, unknown>;
  },
  string(p: Record<string, unknown>, key: string, allowEmpty = false): string {
    const v = p[key];
    if (typeof v !== "string" || (v === "" && !allowEmpty)) {
      throw new RpcError(
        ErrorCode.InvalidParams,
        `"${key}" must be a ${allowEmpty ? "" : "non-empty "}string`,
      );
    }
    return v;
  },
  optString(p: Record<string, unknown>, key: string): string | undefined {
    return p[key] === undefined ? undefined : params.string(p, key);
  },
  bool(p: Record<string, unknown>, key: string): boolean {
    const v = p[key];
    if (typeof v !== "boolean")
      throw new RpcError(ErrorCode.InvalidParams, `"${key}" must be true or false`);
    return v;
  },
  optBool(p: Record<string, unknown>, key: string): boolean | undefined {
    return p[key] === undefined ? undefined : params.bool(p, key);
  },
  optInt(p: Record<string, unknown>, key: string, min: number): number | undefined {
    const v = p[key];
    if (v === undefined) return undefined;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min) {
      throw new RpcError(
        ErrorCode.InvalidParams,
        `"${key}" must be a whole number of ${min} or more`,
      );
    }
    return v;
  },
  optStrings(p: Record<string, unknown>, key: string): string[] | undefined {
    const v = p[key];
    if (v === undefined) return undefined;
    if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && x !== "")) {
      throw new RpcError(ErrorCode.InvalidParams, `"${key}" must be a list of names`);
    }
    return v as string[];
  },
};
