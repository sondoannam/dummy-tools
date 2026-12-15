import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { listTerminals } from "@/lib/os";
import { useRpc } from "@/lib/queries";
import { setMenuBarOnly, setStartAtLogin, shellSettings } from "@/lib/shell";
import { THEMES, type Theme, useUi } from "./store";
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

function Check({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[var(--ink)]"
      />
      {children}
    </label>
  );
}

const select =
  "h-8 rounded-md border border-line-strong bg-pane px-2 outline-none focus:outline-2 focus:outline-focus";

export function Settings() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const terminal = useUi((s) => s.terminal);
  const setTerminal = useUi((s) => s.setTerminal);
  const openIn = useUi((s) => s.openIn);
  const setOpenIn = useUi((s) => s.setOpenIn);
  const claudePath = useUi((s) => s.claudePath);
  const setClaudePath = useUi((s) => s.setClaudePath);
  const terminals = useQuery({ queryKey: ["terminals"], queryFn: listTerminals });
  const warnAt = useUi((s) => s.warnAt);
  const notifyOn = useUi((s) => s.notifyOn);
  const setNotifyOn = useUi((s) => s.setNotifyOn);
  const trayTitle = useUi((s) => s.trayTitle);
  const setTrayTitle = useUi((s) => s.setTrayTitle);
  const queryClient = useQueryClient();
  const shell = useQuery({ queryKey: ["shell"], queryFn: shellSettings });
  const change = async (done: Promise<unknown>) => {
    try {
      await done;
    } catch (error) {
      useUi.getState().toast(`Could not change that: ${String(error)}`);
    }
    await queryClient.invalidateQueries({ queryKey: ["shell"] });
  };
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
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Row>
        <Row title="Open Claude Code in" hint="Where Open and Continue start it.">
          <select
            aria-label="Open Claude Code in"
            className={select}
            value={openIn}
            onChange={(e) => setOpenIn(e.target.value === "terminal" ? "terminal" : "app")}
          >
            <option value="app">A tab in dummie</option>
            <option value="terminal">My terminal app</option>
          </select>
        </Row>
        <Row title="Terminal app" hint="Used when Claude Code opens in your terminal app.">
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
        <Row
          title="Menu bar"
          hint="Closing this window keeps dummie in the menu bar. Quit it from there."
        >
          <div className="space-y-2">
            <Check checked={trayTitle} onChange={setTrayTitle}>
              Show the busiest 5-hour use next to the icon (macOS)
            </Check>
            <Check checked={notifyOn} onChange={setNotifyOn}>
              Notify me when a profile passes {warnAt}% of a limit, and when it runs out
            </Check>
            <Check
              checked={!!shell.data?.menuBarOnly}
              disabled={!shell.data}
              onChange={(on) => void change(setMenuBarOnly(on))}
            >
              Live in the menu bar only, without a Dock or taskbar icon
            </Check>
            <Check
              checked={!!shell.data?.startAtLogin}
              disabled={!shell.data}
              onChange={(on) => void change(setStartAtLogin(on))}
            >
              Start in the menu bar when I log in
            </Check>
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
