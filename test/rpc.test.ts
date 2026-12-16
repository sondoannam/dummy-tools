import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as readline from "node:readline";
import { PassThrough } from "node:stream";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ErrorCode, PROTOCOL_VERSION } from "../src/rpc/protocol";
import { type RpcModule, serve } from "../src/rpc/server";

type Message = {
  id?: number | string | null;
  result?: unknown;
  error?: { code: number; message: string };
  method?: string;
  params?: unknown;
};

/** Run the server on in-memory streams with the given lines, return every line it wrote. */
async function exchange(
  lines: string[],
  modules: Record<string, () => Promise<RpcModule>>,
): Promise<Message[]> {
  const input = new PassThrough();
  const output = new PassThrough();
  const chunks: string[] = [];
  output.on("data", (c) => chunks.push(String(c)));
  const done = serve(input, output, { modules });
  input.end(`${lines.join("\n")}\n`);
  await done;
  return chunks
    .join("")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

describe("rpc server", () => {
  let loads = 0;
  const closed: string[] = [];
  const modules = {
    test: async (): Promise<RpcModule> => {
      loads++;
      return {
        methods: {
          "test.echo": (p) => p,
          "test.fail": () => {
            throw new Error("it broke");
          },
          "test.closing": (_p, call) => {
            call.onClose(() => closed.push(String(call.id)));
            return "ok";
          },
          "test.talk": (_p, call) => {
            call.notify("log", { message: "working", request: call.id });
            return "done";
          },
        },
      };
    },
  };
  beforeEach(() => {
    loads = 0;
    closed.length = 0;
  });
  const req = (id: number | string, method: string, params?: unknown) =>
    JSON.stringify({ jsonrpc: "2.0", id, method, params });

  it("answers requests and loads a module once", async () => {
    const out = await exchange(
      [req(1, "test.echo", { a: 1 }), req("two", "test.echo", {})],
      modules,
    );
    expect(out).toContainEqual({ jsonrpc: "2.0", id: 1, result: { a: 1 } });
    expect(out).toContainEqual({ jsonrpc: "2.0", id: "two", result: {} });
    expect(loads).toBe(1);
  });

  it("reports bad input with JSON-RPC error codes", async () => {
    const out = await exchange(
      [
        "{not json",
        JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "test.echo" }]),
        JSON.stringify({ jsonrpc: "1.0", id: 2, method: "test.echo" }),
        req(3, "test.missing"),
        req(4, "nomodule.x"),
        req(5, "constructor.x"),
        JSON.stringify({ jsonrpc: "2.0", id: 6, method: "test.echo", params: 5 }),
      ],
      modules,
    );
    const codes = Object.fromEntries(out.map((m) => [String(m.id), m.error?.code]));
    expect(codes).toEqual({
      null: ErrorCode.InvalidRequest, // the batch; the parse error also has id null
      "2": ErrorCode.InvalidRequest,
      "3": ErrorCode.MethodNotFound,
      "4": ErrorCode.MethodNotFound,
      "5": ErrorCode.MethodNotFound,
      "6": ErrorCode.InvalidRequest,
    });
    expect(out.filter((m) => m.error?.code === ErrorCode.ParseError)).toHaveLength(1);
  });

  it("turns thrown errors into a message without a stack", async () => {
    const [m] = await exchange([req(1, "test.fail")], modules);
    expect(m.error).toEqual({ code: ErrorCode.Failed, message: "it broke" });
  });

  it("sends notifications before the reply", async () => {
    const out = await exchange([req(7, "test.talk")], modules);
    expect(out).toEqual([
      { jsonrpc: "2.0", method: "log", params: { message: "working", request: 7 } },
      { jsonrpc: "2.0", id: 7, result: "done" },
    ]);
  });

  it("cancels a request that has not started", async () => {
    const out = await exchange(
      [
        req(1, "test.echo", {}),
        JSON.stringify({ jsonrpc: "2.0", method: "$/cancel", params: { id: 1 } }),
      ],
      modules,
    );
    expect(out).toEqual([
      { jsonrpc: "2.0", id: 1, error: { code: ErrorCode.Cancelled, message: "Cancelled" } },
    ]);
  });

  it("runs cleanup once the client has gone", async () => {
    const out = await exchange([req(1, "test.closing"), req(2, "test.closing")], modules);
    expect(out.map((m) => m.result)).toEqual(["ok", "ok"]);
    expect(closed).toEqual(["1", "2"]);
  });

  it("refuses an id that is still in use", async () => {
    const out = await exchange([req(1, "test.echo", {}), req(1, "test.echo", {})], modules);
    expect(out.filter((m) => m.error?.code === ErrorCode.InvalidRequest)).toHaveLength(1);
  });
});

// Protocol tests against the built CLI, the way the desktop app runs it
const cli = path.join(__dirname, "..", "dist", "cli.js");

class Client {
  private next = 1;
  private waiting = new Map<number, (m: Message) => void>();
  readonly notes: Message[] = [];
  readonly stderr: string[] = [];

  constructor(readonly proc: ChildProcessWithoutNullStreams) {
    readline.createInterface({ input: proc.stdout }).on("line", (line) => {
      const m = JSON.parse(line) as Message;
      if (typeof m.id === "number" && this.waiting.has(m.id)) {
        this.waiting.get(m.id)?.(m);
        this.waiting.delete(m.id);
      } else this.notes.push(m);
    });
    proc.stderr.on("data", (c) => this.stderr.push(String(c)));
  }

  call(method: string, params?: unknown): Promise<Message> {
    const id = this.next++;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  async result<T>(method: string, params?: unknown): Promise<T> {
    const m = await this.call(method, params);
    if (m.error) throw new Error(`${method}: ${m.error.code} ${m.error.message}`);
    return m.result as T;
  }

  close(): Promise<number | null> {
    return new Promise((resolve) => {
      this.proc.on("exit", resolve);
      this.proc.stdin.end();
    });
  }
}

describe("dummie rpc (built)", () => {
  let home: string;
  let client: Client;

  beforeAll(() => {
    if (!fs.existsSync(cli)) throw new Error("dist/cli.js missing: run `npm run build` first");
  });

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-rpc-"));
    const main = path.join(home, ".claude");
    fs.mkdirSync(path.join(main, "agents"), { recursive: true });
    fs.writeFileSync(path.join(main, "agents", "planner.md"), "# planner");
    fs.writeFileSync(path.join(main, "CLAUDE.md"), "# rules");
    client = new Client(
      spawn(process.execPath, [cli, "rpc"], {
        env: {
          ...process.env,
          HOME: home,
          USERPROFILE: home,
          DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
          DUMMIE_CLAUDE_BIN: path.join(home, "no-claude"),
          DUMMIE_CONFIG: path.join(home, "no-config.json"),
        },
      }),
    );
  });

  afterEach(async () => {
    if (client.proc.exitCode === null) await client.close();
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("says hello with its protocol and core versions", async () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
    const hello = await client.result("app.hello", { client: "test" });
    expect(hello).toEqual({
      protocol: PROTOCOL_VERSION,
      core: pkg.version,
      standalone: false,
      platform: process.platform,
    });
  });

  it("captures, adds, plans, applies and undoes an apply", async () => {
    await client.result("claude.capture", {});
    expect(await client.result("claude.store", {})).toMatchObject({ hasContent: true, legacy: [] });

    const added = await client.result<{ profile: { dir: string }; apply?: { backups: string[] } }>(
      "claude.profiles.add",
      { name: "alt", apply: false },
    );
    expect(added.profile.dir).toBe(path.join(home, ".claude-alt"));
    expect(added.apply).toBeUndefined();

    const plan = await client.result<{ applied: { summary: string }[] }>("claude.plan", {
      profiles: ["alt"],
    });
    expect(plan.applied.map((a) => a.summary)).toContain("link agents");
    expect(fs.existsSync(path.join(home, ".claude-alt"))).toBe(false);

    const applied = await client.result<{ backups: string[]; failed: unknown[] }>("claude.apply", {
      profiles: ["alt"],
    });
    expect(applied.failed).toEqual([]);
    expect(fs.lstatSync(path.join(home, ".claude-alt", "agents")).isSymbolicLink()).toBe(true);

    const { backups } = await client.result<{ backups: { id: string; kind: string }[] }>(
      "claude.backups.list",
      {},
    );
    expect(backups[0]).toMatchObject({ id: applied.backups[0], kind: "apply", restorable: true });

    const restored = await client.result<{ removed: string[]; safety: string }>(
      "claude.backups.restore",
      { id: applied.backups[0] },
    );
    expect(restored.removed.length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(home, ".claude-alt"))).toBe(false);

    const status = await client.result<{ profiles: { name: string; pending: string[] }[] }>(
      "claude.status",
      {},
    );
    expect(status.profiles.map((p) => p.name)).toEqual(["main", "alt"]);
    expect(await client.close()).toBe(0);
    // Nothing but protocol lines went to stdout (a stray line would have failed JSON.parse)
  });

  it("lists the shared setup, changes what a profile shares and labels it", async () => {
    await client.result("claude.capture", {});
    await client.result("claude.profiles.add", { name: "alt", apply: false });
    type Matrix = { items: { id: string; cells: Record<string, string> }[]; captured: unknown };
    const matrix = await client.result<Matrix>("claude.setup.matrix", {});
    expect(matrix.captured).toMatchObject({ from: "main" });
    const id = matrix.items[0].id;
    const toggled = await client.result<Matrix>("claude.setup.toggle", {
      profile: "alt",
      item: id,
      share: false,
    });
    expect(toggled.items[0].cells.alt).toBe("local");
    const missing = await client.call("claude.setup.toggle", {
      profile: "alt",
      item: "skills/none",
      share: false,
    });
    expect(missing.error?.code).toBe(ErrorCode.NotFound);

    const env = await client.result<{ command: string }>("claude.env", {
      profile: "alt",
      shell: "fish",
    });
    expect(env.command).toMatch(/^set -gx CLAUDE_CONFIG_DIR '.+'$/);
    const badShell = await client.call("claude.env", { profile: "alt", shell: "tcsh" });
    expect(badShell.error?.code).toBe(ErrorCode.InvalidParams);

    await client.result("claude.profiles.label", { name: "alt", label: "Side" });
    const extra = await client.result<{ profiles: unknown[] }>("claude.profiles.extra", {});
    expect(extra.profiles).toContainEqual({ name: "alt", label: "Side" });
    await client.result("claude.profiles.label", { name: "alt", label: "" });
    const cleared = await client.result<{ profiles: unknown[] }>("claude.profiles.extra", {});
    expect(cleared.profiles).toContainEqual({ name: "alt" });
  });

  it("lists sessions with paging", async () => {
    const project = path.join(home, ".claude", "projects", "-work");
    fs.mkdirSync(project, { recursive: true });
    for (const [i, id] of ["1", "2", "3"].entries()) {
      const sid = `0000000${id}-0000-0000-0000-000000000000`;
      const line = JSON.stringify({
        type: "user",
        sessionId: sid,
        cwd: "/work",
        message: { role: "user", content: `prompt number ${id} ${"x".repeat(200)}` },
      });
      const file = path.join(project, `${sid}.jsonl`);
      fs.writeFileSync(file, `${line}\n`);
      fs.utimesSync(file, 1000 + i, 1000 + i);
    }
    const page = await client.result<{
      total: number;
      sessions: { id: string; updated: string }[];
    }>("claude.sessions.list", { offset: 1, limit: 1 });
    expect(page.total).toBe(3);
    expect(page.sessions).toHaveLength(1);
    expect(page.sessions[0].id.startsWith("00000002")).toBe(true);
    expect(page.sessions[0].updated).toMatch(/^\d{4}-\d\d-\d\dT/);

    const found = await client.result<{ total: number; sessions: { id: string }[] }>(
      "claude.sessions.list",
      { search: "number 3" },
    );
    expect(found.sessions.map((s) => s.id)).toEqual(["00000003-0000-0000-0000-000000000000"]);

    const detail = await client.result<{ prompts: string[] }>("claude.sessions.detail", {
      profile: "main",
      id: "00000001-0000-0000-0000-000000000000",
    });
    expect(detail.prompts).toHaveLength(1);
    expect(detail.prompts[0]).toMatch(/^prompt number 1 x+/);
    const missing = await client.call("claude.sessions.detail", { profile: "main", id: "../x" });
    expect(missing.error?.code).toBe(ErrorCode.NotFound);
  });

  it("turns usage tracking on and lists what the status line recorded", async () => {
    await client.result("claude.store", {});
    const shim = await client.result<{ path: string }>("app.installShim", {});
    expect(fs.existsSync(shim.path)).toBe(true);
    const on = await client.result<{ tracking: boolean; settings: string }>("usage.track", {
      profile: "main",
      on: true,
    });
    expect(on.tracking).toBe(true);
    expect(JSON.parse(fs.readFileSync(on.settings, "utf8")).statusLine.command).toMatch(
      / claude statusline$/,
    );
    const line = spawn(process.execPath, [cli, "claude", "statusline"], {
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        CLAUDE_CONFIG_DIR: "",
        DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
      },
    });
    line.stdin.end(
      JSON.stringify({ rate_limits: { seven_day: { used_percentage: 61, resets_at: 4e9 } } }),
    );
    await new Promise((r) => line.on("exit", r));
    const list = await client.result<{
      usage: { profile: string; tracking: boolean; week: { used: number } | null }[];
    }>("usage.list", {});
    expect(list.usage).toContainEqual(
      expect.objectContaining({
        profile: "main",
        tracking: true,
        week: expect.objectContaining({ used: 61 }),
      }),
    );
    const bad = await client.call("usage.track", { profile: "nobody", on: true });
    expect(bad.error?.message).toContain('Unknown profile "nobody"');
  });

  it("sends a change notice while watching", async () => {
    await client.result("claude.store", {});
    const first = await client.result<{ watching: number }>("app.watch", {});
    expect(first.watching).toBeGreaterThan(0);
    expect(await client.result("app.watch", {})).toEqual(first);
    const project = path.join(home, ".claude", "projects", "-work");
    fs.mkdirSync(project, { recursive: true });
    // macOS can drop events that land right after a watch starts, and a busy runner is
    // slow to deliver the rest, so keep writing until a notice comes, as a live session would
    const until = Date.now() + 15000;
    for (let i = 0; !client.notes.some((n) => n.method === "changed"); i++) {
      if (Date.now() > until) throw new Error("no change notice");
      if (i % 10 === 0) fs.appendFileSync(path.join(project, "a.jsonl"), "x\n");
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(client.notes.find((n) => n.method === "changed")?.params).toMatchObject({
      area: expect.stringMatching(/^(store|profiles|sessions)$/),
    });
    expect(await client.close()).toBe(0);
  }, 20000);

  it("reads a folder tree for strucview", async () => {
    const dir = path.join(home, "proj");
    fs.mkdirSync(path.join(dir, "src", "lib"), { recursive: true });
    fs.mkdirSync(path.join(dir, "node_modules", "x"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "lib", "a.ts"), "");
    fs.writeFileSync(path.join(dir, "README.md"), "");
    const res = (await client.result("strucview.tree", { dir, level: 2 })) as {
      output: string;
      entries: number;
    };
    expect(res.output.split("\n")).toEqual([
      "proj",
      "├── src",
      "│   └── lib",
      "│       └── [...]",
      "└── README.md",
    ]);
    expect(res.entries).toBe(3);
    const all = (await client.result("strucview.tree", { dir, level: "all", format: "md" })) as {
      output: string;
    };
    expect(all.output).toContain("a.ts");
    expect(all.output.startsWith("```text")).toBe(true);
    const fromHome = (await client.result("strucview.tree", { dir: "~/proj", level: 1 })) as {
      output: string;
    };
    expect(fromHome.output.split("\n")[0]).toBe("proj");
    const bad = await client.call("strucview.tree", { dir, level: -1 });
    expect(bad.error?.code).toBe(ErrorCode.InvalidParams);
    const missing = await client.call("strucview.tree", { dir: path.join(home, "nope") });
    expect(missing.error?.code).toBe(ErrorCode.Failed);
  });

  it("maps refusals to error codes", async () => {
    const bad = await client.call("claude.profiles.add", { name: 5 });
    expect(bad.error?.code).toBe(ErrorCode.InvalidParams);
    const missing = await client.call("claude.backups.restore", { id: "nope" });
    expect(missing.error).toEqual({ code: ErrorCode.NotFound, message: 'No backup named "nope"' });
    const root = path.join(home, ".dummie", "claude");
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(
      path.join(root, ".lock"),
      JSON.stringify({ pid: process.pid, host: os.hostname(), started: "", command: "apply" }),
    );
    const locked = await client.call("claude.capture", {});
    expect(locked.error?.code).toBe(ErrorCode.StoreLocked);
  });
});
