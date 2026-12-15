import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { listTerminals } from "@/lib/os";
import { useRpc } from "@/lib/queries";
import { type Theme, useUi } from "./store";
import { PageHeader } from "./ui";

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,16rem)_minmax(0,1fr)] gap-x-8 gap-y-2 py-4 max-[720px]:grid-cols-[minmax(0,1fr)]">
      <div>
        <p className="font-semibold">{title}</p>
        {hint ? <p className="text-[13px] text-ink-3">{hint}</p> : null}
      </div>
      <div>{children}</div>
    </div>
  );
}

const select =
  "h-8 rounded-md border border-line-strong bg-pane px-2 outline-none focus:outline-2 focus:outline-focus";

export function Settings() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const terminal = useUi((s) => s.terminal);
  const setTerminal = useUi((s) => s.setTerminal);
  const claudePath = useUi((s) => s.claudePath);
  const setClaudePath = useUi((s) => s.setClaudePath);
  const terminals = useQuery({ queryKey: ["terminals"], queryFn: listTerminals });
  const hello = useRpc("app.hello", { client: "desktop" });
  const store = useRpc("claude.store", {});

  return (
    <div>
      <PageHeader title="Settings" />
      <div className="divide-y divide-line px-6">
        <Row title="Theme">
          <select
            aria-label="Theme"
            className={select}
            value={theme}
            onChange={(e) => setTheme(e.target.value as Theme)}
          >
            <option value="system">Same as the system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Row>
        <Row title="Terminal" hint="Where Open and Resume start Claude Code.">
          <select
            aria-label="Terminal"
            className={select}
            value={terminal}
            onChange={(e) => setTerminal(e.target.value)}
          >
            <option value="auto">The first one found</option>
            {terminals.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Row>
        <Row
          title="Claude Code"
          hint="Found on your PATH. Name the program if dummie cannot find it."
        >
          <input
            aria-label="Path to claude"
            placeholder="claude"
            value={claudePath}
            onChange={(e) => setClaudePath(e.target.value)}
            className={`${select} w-80 font-mono text-[12.5px]`}
            spellCheck={false}
          />
        </Row>
        <Row title="Menu bar">
          <div className="space-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" defaultChecked className="size-4 accent-[var(--ink)]" />
              Show usage in the menu bar
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-[var(--ink)]" />
              Live in the menu bar only, without a Dock icon
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-[var(--ink)]" />
              Start when I log in
            </label>
          </div>
        </Row>
        <Row title="About">
          <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-y-1 text-[13px]">
            <dt className="text-ink-3">Core</dt>
            <dd>{hello.data ? `dummie ${hello.data.core}` : "…"}</dd>
            <dt className="text-ink-3">Protocol</dt>
            <dd>{hello.data?.protocol ?? "…"}</dd>
            <dt className="text-ink-3">Shared setup</dt>
            <dd className="font-mono text-[12px]">
              {store.data?.root.replace(/^\/Users\/[^/]+/, "~") ?? "…"}
            </dd>
          </dl>
        </Row>
      </div>
    </div>
  );
}
