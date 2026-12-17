import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Archive,
  PanelLeftClose,
  PanelLeftOpen,
  PanelTop,
  Search,
  Settings,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { useRpc } from "@/lib/queries";
import { inTauri } from "@/lib/rpc";
import { moduleGroups } from "@/modules";
import { type IconHandle, NavIcon } from "./icons";
import { Palette } from "./Palette";
import { ResizeHandle, usePane } from "./panes";
import { applyTheme, useUi } from "./store";
import { Kbd } from "./ui";
import { Welcome } from "./Welcome";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = mac ? "⌘" : "Ctrl";

/**
 * On macOS the window's title bar is a transparent overlay (tauri.conf.json), so
 * the sidebar runs to the top edge and the window buttons sit on it. Each column
 * keeps a strip at the top that drags the window.
 */
const overlayTitleBar = mac && inTauri();
const TITLE_BAR = 30;

function TitleBarStrip() {
  return overlayTitleBar ? (
    <div data-tauri-drag-region aria-hidden className="shrink-0" style={{ height: TITLE_BAR }} />
  ) : null;
}

function NavLink({
  to,
  title,
  icon: Icon,
  compact = false,
}: {
  to: string;
  title: string;
  icon: typeof Search;
  compact?: boolean;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active = to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`);
  const icon = useRef<IconHandle>(null);
  const still = useReducedMotion();
  const start = () => (still ? undefined : icon.current?.startAnimation());
  const stop = () => icon.current?.stopAnimation();
  return (
    <Link
      to={to}
      onMouseEnter={start}
      onMouseLeave={stop}
      onFocus={start}
      onBlur={stop}
      aria-current={active ? "page" : undefined}
      aria-label={compact ? title : undefined}
      title={compact ? title : undefined}
      className={`flex h-8 items-center gap-2.5 rounded-md ${compact ? "justify-center px-0" : "px-2.5"} ${
        active
          ? "bg-pane font-semibold text-ink shadow-[0_0_0_1px_var(--line)]"
          : "text-ink-2 hover:bg-hover hover:text-ink"
      }`}
    >
      <NavIcon ref={icon} icon={Icon} size={16} strokeWidth={active ? 2.25 : 1.75} />
      {compact ? null : title}
    </Link>
  );
}

function CoreStatus({ compact }: { compact: boolean }) {
  const hello = useRpc("app.hello", { client: "desktop" });
  if (!inTauri()) {
    return compact ? null : (
      <p className="px-2.5 text-[12px] text-ink-3">Browser preview with sample data</p>
    );
  }
  const ok = !!hello.data;
  return (
    <div
      className={`flex items-center gap-2 text-[12px] text-ink-3 ${compact ? "justify-center" : "px-2.5"}`}
      role="status"
      title={compact ? (ok ? `Core ${hello.data.core}` : "Core not running") : undefined}
    >
      <span
        aria-hidden
        className="size-1.5 rounded-full"
        style={{ background: ok ? "var(--good)" : hello.error ? "var(--seg-hot)" : "var(--ink-3)" }}
      />
      {compact
        ? null
        : ok
          ? `Core ${hello.data.core}`
          : hello.error
            ? "Core not running"
            : "Starting the core…"}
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
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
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
          </motion.div>
        ))}
      </AnimatePresence>
    </section>
  );
}

/** Each screen fades in when you move to it. */
function RouteFade({ children }: { children: React.ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <motion.div
      key={path}
      // Opacity only: a transform here would change where fixed elements inside a screen sit.
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      // A definite height, so screens that fill the pane (Terminals, Snap) get one; longer screens still scroll in the parent.
      className="h-full"
      data-testid="route-fade"
    >
      {children}
    </motion.div>
  );
}

export function Layout() {
  const theme = useUi((s) => s.theme);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const sidebar = usePane("sidebar", 216, 176, 320);
  const compact = sidebar.collapsed;
  const toggleSidebar = sidebar.toggle;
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
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen, toggleSidebar]);

  return (
    <div className="flex h-full">
      <aside
        // The window buttons need 76px when the sidebar is narrow.
        style={{ width: compact ? (overlayTitleBar ? 76 : 56) : sidebar.size }}
        className={`glass-sidebar pane-anim flex shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-sidebar pb-3 max-[720px]:hidden ${overlayTitleBar ? "pt-0" : "pt-3"} ${compact ? "px-2" : "px-3"}`}
      >
        {overlayTitleBar ? (
          <div className="-mb-4">
            <TitleBarStrip />
          </div>
        ) : null}
        <div
          data-tauri-drag-region={overlayTitleBar ? true : undefined}
          className={`flex items-center gap-2 pt-1 ${compact ? "justify-center" : "pl-2.5"}`}
        >
          {compact ? null : (
            <span className="flex-1 text-[17px] font-bold tracking-[-0.02em]">dummie</span>
          )}
          <button
            type="button"
            onClick={sidebar.toggle}
            aria-label={compact ? "Expand the sidebar" : "Collapse the sidebar"}
            title={`${compact ? "Expand" : "Collapse"} the sidebar (${modKey} B)`}
            className="rounded-md p-1 text-ink-3 hover:bg-hover hover:text-ink"
          >
            {compact ? (
              <PanelLeftOpen size={16} aria-hidden />
            ) : (
              <PanelLeftClose size={16} aria-hidden />
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={compact ? "Search" : undefined}
          title={compact ? `Search (${modKey} K)` : undefined}
          className={`flex h-8 items-center gap-2 rounded-md border border-line bg-pane text-ink-3 hover:border-line-strong hover:text-ink-2 ${compact ? "justify-center" : "px-2.5"}`}
        >
          <Search size={15} aria-hidden />
          {compact ? null : (
            <>
              <span className="flex-1 text-left">Search</span>
              <Kbd>{modKey} K</Kbd>
            </>
          )}
        </button>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-4">
          {moduleGroups.map((m) => (
            <div
              key={m.title}
              className={compact ? "border-t border-line pt-3 first:border-t-0 first:pt-0" : ""}
            >
              {compact ? null : (
                <p className="mb-1 px-2.5 text-[12px] font-semibold text-ink-3">{m.title}</p>
              )}
              <div className="flex flex-col gap-0.5">
                {m.nav.map((n) => (
                  <NavLink
                    key={n.path}
                    to={n.path}
                    title={n.title}
                    icon={n.icon}
                    compact={compact}
                  />
                ))}
              </div>
            </div>
          ))}
          <div className="mt-auto flex flex-col gap-0.5">
            {inTauri() ? null : (
              <NavLink to="/menu-bar" title="Menu bar" icon={PanelTop} compact={compact} />
            )}
            <NavLink to="/backups" title="Backups" icon={Archive} compact={compact} />
            <NavLink to="/settings" title="Settings" icon={Settings} compact={compact} />
          </div>
        </nav>
        <CoreStatus compact={compact} />
      </aside>
      {compact ? null : (
        <ResizeHandle pane={sidebar} label="Sidebar width" className="max-[720px]:hidden" />
      )}
      <main className="flex min-w-0 flex-1 flex-col bg-pane">
        <TitleBarStrip />
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
          <RouteFade>
            <Outlet />
          </RouteFade>
        </div>
      </main>
      <Palette />
      <Welcome />
      <Toasts />
    </div>
  );
}
