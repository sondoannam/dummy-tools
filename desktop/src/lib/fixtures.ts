import type {
  ActionView,
  BackupView,
  ProfileConnectorsView,
  ProfileView,
  SessionView,
  TreeView,
} from "@core/rpc/protocol";
import { ErrorCode, PROTOCOL_VERSION } from "@core/rpc/protocol";
import type { TreeNode } from "@core/types";
import type { CellState, ProfileExtra, SetupItem, UsageView } from "./planned";
import { type Bridge, RpcFailure } from "./rpc";

/**
 * Sample data for the browser build: three profiles on one laptop, a week of
 * conversations, a setup that has drifted a little. Times are relative to now, so
 * the screens always look current. Calls that change things change this data.
 */

const HOME = "/Users/you";
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();

interface State {
  profiles: ProfileView[];
  extra: ProfileExtra[];
  sessions: SessionView[];
  usage: UsageView[];
  items: SetupItem[];
  backups: BackupView[];
}

function seedSessions(): SessionView[] {
  const rows: [string, string, string, string, number, number][] = [
    [
      "work",
      "Fix the login redirect loop after SSO",
      "work/billing-svc",
      "fix/sso-loop",
      4 * MIN,
      812_000,
    ],
    [
      "main",
      "Migrate the store to schema 2",
      "code/dummy-tools",
      "feat/core-rpc",
      52 * MIN,
      2_400_000,
    ],
    [
      "work",
      "Why does the invoice PDF lose its fonts",
      "work/billing-svc",
      "main",
      3 * HOUR,
      356_000,
    ],
    [
      "main",
      "Plan the desktop app milestones",
      "code/dummy-tools",
      "docs/desktop-app-plan",
      5 * HOUR,
      1_100_000,
    ],
    ["side", "Draft the README install section", "code/blog", "main", 9 * HOUR, 94_000],
    [
      "main",
      "Debug the Windows junction relink",
      "code/dummy-tools",
      "feat/core-rpc",
      1 * DAY,
      640_000,
    ],
    [
      "work",
      "Write a migration for the refunds table",
      "work/billing-svc",
      "feat/refunds",
      1 * DAY + 3 * HOUR,
      520_000,
    ],
    ["side", "Pick a font pairing for the blog", "code/blog", "design", 2 * DAY, 61_000],
    [
      "main",
      "Review CodeRabbit comments on PR 21",
      "code/dummy-tools",
      "docs/desktop-app-plan",
      2 * DAY + 5 * HOUR,
      203_000,
    ],
    [
      "work",
      "Speed up the nightly reconciliation job",
      "work/billing-svc",
      "perf/recon",
      3 * DAY,
      1_900_000,
    ],
    ["main", "Rename strucview flags", "code/dummy-tools", "main", 4 * DAY, 150_000],
    ["side", "Set up Astro content collections", "code/blog", "main", 6 * DAY, 430_000],
  ];
  return rows.map(([profile, title, cwd, branch, age, size], i) => ({
    profile,
    id: `${(0x4f1a2b3c + i * 7919).toString(16)}-1c2d-4e5f-8a9b-${(1000 + i).toString(16).padStart(12, "0")}`,
    file: `${HOME}/.claude${profile === "main" ? "" : `-${profile}`}/projects/-Users-you-${cwd.replace("/", "-")}/${i}.jsonl`,
    cwd: `${HOME}/${cwd}`,
    branch,
    title,
    updated: at(-age),
    bytes: size,
    open: i === 0,
  }));
}

function seedItems(): SetupItem[] {
  const all = (state: CellState, work: CellState = state, side: CellState = state) => ({
    main: state,
    work,
    side,
  });
  return [
    {
      id: "CLAUDE.md",
      group: "Instructions",
      name: "CLAUDE.md",
      note: "Your global instructions",
      cells: all("shared"),
    },
    {
      id: "keybindings.json",
      group: "Instructions",
      name: "keybindings.json",
      cells: all("shared", "shared", "missing"),
    },
    { id: "agents", group: "Folders", name: "agents/", note: "4 files", cells: all("shared") },
    {
      id: "commands",
      group: "Folders",
      name: "commands/",
      note: "7 files",
      cells: all("shared", "shared", "missing"),
    },
    {
      id: "output-styles",
      group: "Folders",
      name: "output-styles/",
      note: "1 file",
      cells: all("shared"),
    },
    {
      id: "hooks",
      group: "Folders",
      name: "hooks/",
      note: "2 files",
      cells: all("shared", "differs", "shared"),
    },
    { id: "skills/release-notes", group: "Skills", name: "release-notes", cells: all("shared") },
    {
      id: "skills/sql-review",
      group: "Skills",
      name: "sql-review",
      cells: all("shared", "shared", "missing"),
    },
    {
      id: "skills/playwright-check",
      group: "Skills",
      name: "playwright-check",
      cells: all("shared", "local", "shared"),
    },
    {
      id: "settings",
      group: "Settings",
      name: "settings.json",
      cells: all("shared", "differs", "shared"),
    },
    { id: "mcp/context7", group: "MCP servers", name: "context7", cells: all("shared") },
    {
      id: "mcp/github",
      group: "MCP servers",
      name: "github",
      cells: all("shared", "shared", "missing"),
    },
    {
      id: "mcp/postgres-local",
      group: "MCP servers",
      name: "postgres-local",
      cells: all("shared", "local", "missing"),
    },
    {
      id: "plugins/frontend-design@claude-plugins-official",
      group: "Plugins",
      name: "frontend-design",
      note: "from claude-plugins-official",
      cells: all("shared", "shared", "missing"),
    },
    {
      id: "plugins/engineering@dummie-account",
      group: "Plugins",
      name: "engineering",
      note: "from the Claude account",
      cells: all("shared", "missing", "missing"),
    },
  ];
}

const SKIPPED_PLUGINS = [
  { id: "pyright-lsp@claude-plugins-official", reason: "turned off in this profile" },
  { id: "team-tools@acme", reason: "installed for one project only (project scope)" },
];

const CONNECTORS: { profiles: ProfileConnectorsView[] } = {
  profiles: [
    {
      profile: "main",
      connectors: [
        { name: "Gmail", state: "connected" },
        { name: "Google Calendar", state: "connected" },
        { name: "Notion", state: "needs-auth" },
      ],
    },
    { profile: "work", connectors: [{ name: "Gmail", state: "connected" }] },
    { profile: "side", connectors: null, error: "claude mcp list took too long" },
  ],
};

function seedBackups(): BackupView[] {
  return [
    {
      id: `${stamp(-52 * MIN)}-main`,
      kind: "apply",
      created: at(-52 * MIN),
      profile: "main",
      changes: 3,
      restorable: true,
    },
    {
      id: `${stamp(-3 * HOUR)}-capture`,
      kind: "store",
      created: at(-3 * HOUR),
      label: "capture",
      changes: 14,
      restorable: true,
    },
    {
      id: `${stamp(-DAY)}-work`,
      kind: "apply",
      created: at(-DAY),
      profile: "work",
      changes: 6,
      restorable: true,
    },
    {
      id: `${stamp(-DAY - HOUR)}-restore-work`,
      kind: "safety",
      created: at(-DAY - HOUR),
      profile: "work",
      restorable: false,
    },
    { id: "20261201-094410-side", kind: "unknown", profile: "side", restorable: false },
  ];
}

function stamp(offset: number): string {
  return at(offset).replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}

function usage(): UsageView[] {
  const history = (base: number, swing: number, week: number) =>
    Array.from({ length: 72 }, (_, i) => {
      const t = i / 72;
      const wave = Math.max(0, Math.sin(i / 3.2) * swing + base + (i % 5) * 2);
      return {
        at: at(-(72 - i) * HOUR),
        fiveHour: Math.min(100, Math.round(wave)),
        week: Math.round(week * (0.55 + 0.45 * t)),
      };
    });
  return [
    {
      profile: "main",
      fiveHour: { used: 31, resets: at(2 * HOUR + 10 * MIN) },
      week: { used: 58, resets: at(3 * DAY + 4 * HOUR) },
      seen: at(-2 * MIN),
      tracking: true,
      history: history(26, 22, 58),
    },
    {
      profile: "work",
      fiveHour: { used: 92, resets: at(47 * MIN) },
      week: { used: 40, resets: at(5 * DAY + HOUR) },
      seen: at(-4 * MIN),
      tracking: true,
      history: history(55, 38, 40),
    },
    {
      profile: "side",
      fiveHour: { used: 8, resets: at(4 * HOUR) },
      week: { used: 12, resets: at(6 * DAY) },
      seen: at(-9 * HOUR),
      tracking: false,
      history: history(4, 8, 12),
    },
  ];
}

const tree: TreeNode = {
  name: "dummy-tools",
  type: "dir",
  children: [
    {
      name: "desktop",
      type: "dir",
      children: [
        { name: "src", type: "dir", truncated: true },
        { name: "src-tauri", type: "dir", truncated: true },
        { name: "package.json", type: "file" },
      ],
    },
    {
      name: "docs",
      type: "dir",
      children: [
        { name: "decisions", type: "dir", truncated: true },
        { name: "plans", type: "dir", truncated: true },
        { name: "ARCHITECTURE.md", type: "file" },
      ],
    },
    {
      name: "scripts",
      type: "dir",
      children: [
        { name: "build-binaries.mjs", type: "file" },
        { name: "e2e-legacy.mjs", type: "file" },
      ],
    },
    {
      name: "src",
      type: "dir",
      children: [
        { name: "claude", type: "dir", truncated: true },
        { name: "commands", type: "dir", truncated: true },
        { name: "rpc", type: "dir", truncated: true },
        { name: "cli.ts", type: "file" },
        { name: "strucview.ts", type: "file" },
      ],
    },
    { name: "test", type: "dir", truncated: true },
    { name: "AGENTS.md", type: "file" },
    { name: "CLAUDE.md", type: "symlink", target: "AGENTS.md" },
    { name: "package.json", type: "file" },
    { name: "README.md", type: "file" },
  ],
};

function prune(node: TreeNode, depth: number, dirsOnly: boolean): TreeNode {
  if (node.type !== "dir" || !node.children) return node;
  if (depth <= 0) return { name: node.name, type: "dir", truncated: true };
  const children = node.children
    .filter((c) => !dirsOnly || c.type === "dir")
    .map((c) => prune(c, depth - 1, dirsOnly));
  return { ...node, children };
}

function lines(node: TreeNode, prefix: string, out: string[]) {
  const children = node.children ?? [];
  children.forEach((child, i) => {
    const last = i === children.length - 1;
    const label = child.type === "symlink" ? `${child.name} -> ${child.target}` : child.name;
    out.push(`${prefix}${last ? "└── " : "├── "}${label}`);
    const next = prefix + (last ? "    " : "│   ");
    if (child.truncated) out.push(`${next}└── [...]`);
    else if (child.children) lines(child, next, out);
  });
}

function count(node: TreeNode): number {
  return (node.children ?? []).reduce((n, c) => n + 1 + count(c), 0);
}

function treeView(params: {
  level?: number | "all";
  dirsOnly?: boolean;
  format?: string;
}): TreeView {
  const level = params.level === "all" || params.level === undefined ? 99 : params.level;
  const t = { ...prune(tree, level, !!params.dirsOnly), name: "dummy-tools" };
  const out = [t.name];
  lines(t, "", out);
  const text = out.join("\n");
  const output =
    params.format === "json"
      ? JSON.stringify(t, null, 2)
      : params.format === "md"
        ? `\`\`\`text\n${text}\n\`\`\``
        : text;
  return { tree: t, output, entries: count(t) };
}

function planFor(state: State, names?: string[]): ActionView[] {
  const actions: ActionView[] = [];
  for (const item of state.items) {
    for (const [profile, cell] of Object.entries(item.cells)) {
      if (names?.length && !names.includes(profile)) continue;
      const dir = state.profiles.find((p) => p.name === profile)?.dir ?? profile;
      if (cell === "missing" || cell === "differs") {
        const verb = cell === "missing" ? "Link" : "Replace";
        actions.push({ profile, summary: `${verb} ${dir}/${item.id} with the shared copy` });
      }
    }
  }
  return actions;
}

export function fixtureBridge(): Bridge {
  const state: State = {
    profiles: [
      { name: "main", dir: `${HOME}/.claude`, default: true },
      { name: "work", dir: `${HOME}/.claude-work`, default: false },
      { name: "side", dir: `${HOME}/.claude-side`, default: false },
    ],
    extra: [
      { name: "main", label: "Personal", account: "you@example.com" },
      { name: "work", label: "Work", account: "you@company.example (Company)" },
      { name: "side", label: "Side projects" },
    ],
    sessions: seedSessions(),
    usage: usage(),
    items: seedItems(),
    backups: seedBackups(),
  };
  const listeners = new Set<(method: string, params: unknown) => void>();
  const log = (message: string) => {
    for (const fn of listeners) fn("log", { message });
  };

  const handlers: Record<string, (p: Record<string, unknown>) => unknown> = {
    "app.hello": () => ({
      protocol: PROTOCOL_VERSION,
      core: "2.2.0",
      standalone: true,
      platform: "darwin",
    }),
    "claude.env": (p) => {
      const profile = state.profiles.find((x) => x.name === p.profile);
      if (!profile)
        throw new RpcFailure(ErrorCode.Failed, `Unknown profile "${String(p.profile)}"`);
      const command = profile.default
        ? "unset CLAUDE_CONFIG_DIR"
        : `export CLAUDE_CONFIG_DIR='${profile.dir}'`;
      return { command, shell: "zsh" };
    },
    "claude.store": () => ({ root: `${HOME}/.dummie/claude`, hasContent: true, legacy: [] }),
    "claude.profiles.list": () => ({ profiles: state.profiles }),
    "claude.profiles.extra": () => ({ profiles: state.extra }),
    "claude.profiles.label": (p) => {
      const entry = state.extra.find((x) => x.name === p.name);
      if (!entry) throw new RpcFailure(ErrorCode.Failed, `Unknown profile "${String(p.name)}"`);
      const label = String(p.label ?? "").trim();
      if (label) entry.label = label;
      else delete entry.label;
      return { profile: entry };
    },
    "claude.status": () => ({
      profiles: state.profiles.map((p) => ({
        ...p,
        exists: true,
        loggedIn: p.name !== "side" || true,
        pending: planFor(state, [p.name]).map((a) => a.summary),
      })),
    }),
    "claude.profiles.add": (p) => {
      const name = String(p.name ?? "").trim();
      if (!/^[a-z0-9][a-z0-9-]*$/i.test(name)) {
        throw new RpcFailure(
          ErrorCode.InvalidParams,
          "A profile name uses letters, digits and dashes",
        );
      }
      if (state.profiles.some((x) => x.name === name)) {
        throw new RpcFailure(ErrorCode.Failed, `A profile named "${name}" already exists`);
      }
      const profile = { name, dir: String(p.dir ?? `${HOME}/.claude-${name}`), default: false };
      state.profiles.push(profile);
      state.extra.push({ name });
      for (const item of state.items) item.cells[name] = "shared";
      log(`Linked ${state.items.length} items into ${profile.dir}`);
      return { profile, apply: { applied: [], failed: [], warnings: [], backups: [] } };
    },
    "claude.profiles.remove": (p) => {
      const profile = state.profiles.find((x) => x.name === p.name);
      if (!profile) throw new RpcFailure(ErrorCode.NotFound, `No profile named "${p.name}"`);
      state.profiles = state.profiles.filter((x) => x !== profile);
      state.extra = state.extra.filter((x) => x.name !== profile.name);
      for (const item of state.items) delete item.cells[profile.name];
      return { profile };
    },
    "claude.capture": () => ({ copied: state.items.map((i) => i.id), warnings: [] }),
    "claude.plan": (p) => ({
      applied: planFor(state, p.profiles as string[] | undefined),
      failed: [],
      warnings: [],
      backups: [],
    }),
    "claude.apply": (p) => {
      const names = p.profiles as string[] | undefined;
      const applied = planFor(state, names);
      const touched = new Set(applied.map((a) => a.profile));
      for (const item of state.items) {
        for (const [profile, cell] of Object.entries(item.cells)) {
          if (touched.has(profile) && (cell === "missing" || cell === "differs"))
            item.cells[profile] = "shared";
        }
      }
      const backups = [...touched].map((profile) => {
        const id = `${stamp(0)}-${profile}`;
        state.backups.unshift({
          id,
          kind: "apply",
          created: at(0),
          profile,
          changes: applied.filter((a) => a.profile === profile).length,
          restorable: true,
        });
        return id;
      });
      for (const a of applied) log(a.summary);
      return { applied, failed: [], warnings: [], backups };
    },
    "claude.sessions.list": (p) => {
      const profiles = p.profiles as string[] | undefined;
      const words = String(p.search ?? "")
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      const rows = state.sessions.filter((s) => {
        const hay = `${s.title} ${s.cwd ?? ""} ${s.branch ?? ""} ${s.id}`.toLowerCase();
        return (
          (!profiles?.length || profiles.includes(s.profile)) && words.every((w) => hay.includes(w))
        );
      });
      const offset = Number(p.offset ?? 0);
      const limit = Number(p.limit ?? 50);
      return { sessions: rows.slice(offset, offset + limit), total: rows.length };
    },
    "claude.sessions.detail": (p) => {
      const s = state.sessions.find((x) => x.id === p.id);
      if (!s) throw new RpcFailure(ErrorCode.NotFound, "That conversation is gone");
      return {
        id: s.id,
        prompts: [
          s.title,
          "Show me where this happens first, then propose the smallest fix.",
          "Good. Add a test that fails without the fix.",
        ],
      };
    },
    "app.watch": () => ({ watching: 0 }),
    "claude.backups.list": () => ({ backups: state.backups }),
    "claude.backups.restore": (p) => {
      const b = state.backups.find((x) => x.id === p.id);
      if (!b) throw new RpcFailure(ErrorCode.NotFound, `No backup named "${p.id}"`);
      if (!b.restorable)
        throw new RpcFailure(
          ErrorCode.NotRestorable,
          "This backup has no record of what it changed, so it cannot be undone",
        );
      const safety = `${stamp(0)}-restore-${b.profile ?? "store"}`;
      state.backups.unshift({
        id: safety,
        kind: "safety",
        created: at(0),
        profile: b.profile,
        restorable: false,
      });
      return {
        id: b.id,
        kind: b.kind,
        restored: ["CLAUDE.md", "settings.json"],
        removed: ["skills/sql-review"],
        left: [],
        safety,
      };
    },
    "usage.list": () => ({
      usage: state.profiles.map(
        (p) =>
          state.usage.find((u) => u.profile === p.name) ?? {
            profile: p.name,
            fiveHour: null,
            week: null,
            seen: null,
            tracking: false,
            history: [],
          },
      ),
    }),
    "usage.track": (p) => {
      const profile = state.profiles.find((x) => x.name === p.profile);
      if (!profile) throw new RpcFailure(ErrorCode.Failed, `Unknown profile "${p.profile}"`);
      let u = state.usage.find((x) => x.profile === p.profile);
      if (!u) {
        u = {
          profile: profile.name,
          fiveHour: null,
          week: null,
          seen: null,
          tracking: false,
          history: [],
        };
        state.usage.push(u);
      }
      u.tracking = Boolean(p.on);
      log(`${u.tracking ? "Recording" : "Stopped recording"} usage for ${profile.name}`);
      return { tracking: u.tracking, settings: `${profile.dir}/settings.json` };
    },
    "app.installShim": () => ({ path: "~/.dummie/bin/dummie" }),
    "claude.setup.matrix": () => ({
      items: state.items,
      captured: { at: at(-3 * HOUR), from: "main" },
      skippedPlugins: SKIPPED_PLUGINS,
    }),
    "claude.setup.toggle": (p) => {
      const item = state.items.find((i) => i.id === p.item);
      if (!item) throw new RpcFailure(ErrorCode.NotFound, "No such item in the setup");
      item.cells[String(p.profile)] = p.share ? "differs" : "local";
      return {
        items: state.items,
        captured: { at: at(-3 * HOUR), from: "main" },
        skippedPlugins: SKIPPED_PLUGINS,
      };
    },
    "claude.setup.connectors": () => CONNECTORS,
    "strucview.tree": (p) =>
      treeView(p as { level?: number | "all"; dirsOnly?: boolean; format?: string }),
  };

  return {
    kind: "fixtures",
    async call(method, params) {
      await new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
      const handler = handlers[method];
      if (!handler) throw new RpcFailure(ErrorCode.MethodNotFound, `Unknown method ${method}`);
      // Copies, so a screen never edits the fixtures in place.
      return structuredClone(handler((params ?? {}) as Record<string, unknown>));
    },
    onNotification(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
