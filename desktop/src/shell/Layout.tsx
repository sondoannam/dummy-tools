import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Archive, PanelTop, Search, Settings, X } from "lucide-react";
import { useEffect } from "react";
import { useRpc } from "@/lib/queries";
import { inTauri } from "@/lib/rpc";
import { moduleGroups } from "@/modules";
import { Palette } from "./Palette";
import { applyTheme, useUi } from "./store";
import { Kbd } from "./ui";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = mac ? "⌘" : "Ctrl";

function NavLink({ to, title, icon: Icon }: { to: string; title: string; icon: typeof Search }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active = to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`);
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={`flex h-8 items-center gap-2.5 rounded-md px-2.5 ${
        active
          ? "bg-pane font-semibold text-ink shadow-[0_0_0_1px_var(--line)]"
          : "text-ink-2 hover:bg-hover hover:text-ink"
      }`}
    >
      <Icon size={16} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
      {title}
    </Link>
  );
}

function CoreStatus() {
  const hello = useRpc("app.hello", { client: "desktop" });
  if (!inTauri()) {
    return <p className="px-2.5 text-[12px] text-ink-3">Browser preview with sample data</p>;
  }
  const ok = !!hello.data;
  return (
    <div className="flex items-center gap-2 px-2.5 text-[12px] text-ink-3" role="status">
      <span
        aria-hidden
        className="size-1.5 rounded-full"
        style={{ background: ok ? "var(--good)" : hello.error ? "var(--seg-hot)" : "var(--ink-3)" }}
      />
      {ok ? `Core ${hello.data.core}` : hello.error ? "Core not running" : "Starting the core…"}
    </div>
  );
}

function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <section
      aria-live="polite"
      aria-label="Messages"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(420px,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line-strong bg-pane p-3 shadow-[0_8px_24px_rgba(0,0,0,0.14)]"
        >
          <div className="flex-1">
            <p>{t.text}</p>
            {t.code ? (
              <code className="mt-1.5 block rounded bg-raised px-2 py-1 font-mono text-[12px] break-all text-ink-2">
                {t.code}
              </code>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismiss(t.id)}
            className="rounded p-0.5 text-ink-3 hover:bg-hover hover:text-ink"
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </section>
  );
}

export function Layout() {
  const theme = useUi((s) => s.theme);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  useEffect(() => applyTheme(theme), [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+K belongs to the shell inside a terminal tab; Cmd+K still opens the palette.
      const inTerminal = e.target instanceof Element && e.target.closest(".xterm") !== null;
      if (e.ctrlKey && !e.metaKey && inTerminal) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen]);

  return (
    <div className="grid h-full grid-cols-[216px_minmax(0,1fr)] max-[720px]:grid-cols-[minmax(0,1fr)]">
      <aside className="flex flex-col gap-4 overflow-y-auto border-r border-line bg-sidebar px-3 py-3 max-[720px]:hidden">
        <div className="flex items-center gap-2 px-2.5 pt-1">
          <span className="text-[17px] font-bold tracking-[-0.02em]">dummie</span>
        </div>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-8 items-center gap-2 rounded-md border border-line bg-pane px-2.5 text-ink-3 hover:border-line-strong hover:text-ink-2"
        >
          <Search size={15} aria-hidden />
          <span className="flex-1 text-left">Search</span>
          <Kbd>{modKey} K</Kbd>
        </button>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-4">
          {moduleGroups.map((m) => (
            <div key={m.title}>
              <p className="mb-1 px-2.5 text-[12px] font-semibold text-ink-3">{m.title}</p>
              <div className="flex flex-col gap-0.5">
                {m.nav.map((n) => (
                  <NavLink key={n.path} to={n.path} title={n.title} icon={n.icon} />
                ))}
              </div>
            </div>
          ))}
          <div className="mt-auto flex flex-col gap-0.5">
            {inTauri() ? null : <NavLink to="/menu-bar" title="Menu bar" icon={PanelTop} />}
            <NavLink to="/backups" title="Backups" icon={Archive} />
            <NavLink to="/settings" title="Settings" icon={Settings} />
          </div>
        </nav>
        <CoreStatus />
      </aside>
      <main className="overflow-y-auto bg-pane scrollbar-thin">
        <Outlet />
      </main>
      <Palette />
      <Toasts />
    </div>
  );
}
