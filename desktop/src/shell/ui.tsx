import { LoaderCircle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ButtonHTMLAttributes, type ReactNode, useCallback, useRef, useState } from "react";
import type { CellState } from "@/lib/planned";
import { ShellError } from "@/lib/rpc";

type Variant = "primary" | "plain" | "quiet" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-pane hover:opacity-90 active:opacity-80",
  plain: "border border-line-strong bg-pane text-ink hover:bg-hover active:bg-press",
  quiet: "text-ink-2 hover:bg-hover hover:text-ink active:bg-press",
  danger: "border border-line-strong text-hot hover:bg-hover active:bg-press",
};

/**
 * A button. `busy` marks an action that is under way: the button shows a spinner,
 * says so to screen readers and takes no more clicks until it is done.
 */
/**
 * Tracks which async action is running, so its button can show it is busy and a second
 * press does nothing until the first one ends. Keys tell apart buttons in a list.
 */
export function useBusy() {
  const [running, setRunning] = useState<string | null>(null);
  const live = useRef(false);
  const run = useCallback(async (key: string, action: () => unknown) => {
    if (live.current) return;
    live.current = true;
    setRunning(key);
    try {
      await action();
    } finally {
      live.current = false;
      setRunning(null);
    }
  }, []);
  return { running, run, busy: (key: string) => running === key };
}

export function Button({
  variant = "plain",
  size = "md",
  className = "",
  busy: busyProp = false,
  disabled,
  children,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: "sm" | "md";
  busy?: boolean;
}) {
  const sizes = size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-8 px-3";
  // A handler that returns a promise makes the button busy until it settles. The spinner
  // waits a moment, so quick actions do not flicker, but a second press is ignored at once.
  const [auto, setAuto] = useState(false);
  const pending = useRef(false);
  const press: typeof onClick = (e) => {
    if (pending.current) return;
    const result: unknown = onClick?.(e);
    if (!(result instanceof Promise)) return;
    pending.current = true;
    const show = setTimeout(() => setAuto(true), 120);
    result
      .catch(() => {})
      .finally(() => {
        clearTimeout(show);
        pending.current = false;
        setAuto(false);
      });
  };
  const busy = busyProp || auto;
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-semibold whitespace-nowrap transition-[background-color,color,opacity,transform,box-shadow] duration-150 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:not-aria-busy:opacity-45 aria-busy:opacity-85 ${sizes} ${VARIANTS[variant]} ${className}`}
      {...rest}
      onClick={press}
    >
      {busy ? (
        <LoaderCircle size={size === "sm" ? 13 : 15} className="animate-spin" aria-hidden />
      ) : null}
      {children}
    </button>
  );
}

/**
 * The level meter. Twenty segments, lit from the left; the last quarter turns
 * amber and the last tenth red, as on a mixing desk.
 */
export function Meter({
  value,
  segments = 20,
  height = 10,
  label,
}: {
  value: number | null;
  segments?: number;
  height?: number;
  label: string;
}) {
  const lit = value === null ? 0 : Math.ceil((Math.min(100, Math.max(0, value)) / 100) * segments);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native <meter> can't draw the segments
    <div
      className="meter"
      style={{ "--segments": segments, height } as React.CSSProperties}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value ?? undefined}
      aria-valuetext={value === null ? "no data" : `${value}% used`}
    >
      {Array.from({ length: segments }, (_, i) => {
        const on = i < lit;
        const zone = i >= segments * 0.9 ? "hot" : i >= segments * 0.75 ? "warn" : "on";
        // biome-ignore lint/suspicious/noArrayIndexKey: segments never move
        return <i key={i} data-on={on ? zone : undefined} />;
      })}
    </div>
  );
}

/** Where a profile's cable plugs into one item of the setup. */
export function Jack({ state, color, label }: { state: CellState; color: string; label: string }) {
  return (
    <span
      className="jack"
      data-state={state}
      style={{ "--c": color } as React.CSSProperties}
      role="img"
      aria-label={label}
    />
  );
}

/** A profile's mark: its cable colour as a small plug. */
export function Plug({ color, size = 10 }: { color: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        background: color,
        boxShadow: `0 0 0 2px var(--pane), 0 0 0 3px ${color}`,
      }}
    />
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-raised px-1.5 py-px font-mono text-[11px] text-ink-2">
      {children}
    </kbd>
  );
}

export function PageHeader({
  title,
  detail,
  actions,
}: {
  title: string;
  detail?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-6 pt-5 pb-4">
      <div>
        <h1 className="text-[20px] leading-tight font-bold tracking-[-0.01em]">{title}</h1>
        {detail ? <p className="mt-1 text-ink-2">{detail}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** What a screen shows while it waits, fails, or has nothing yet. */
export function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto my-12 max-w-md px-6 text-center">
      <p className="text-[16px] font-semibold">{title}</p>
      {children ? <div className="mt-1 text-ink-2">{children}</div> : null}
      {action ? <div className="mt-4 flex justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function Loading() {
  return (
    <div className="px-6 py-8 text-ink-3" role="status">
      Loading…
    </div>
  );
}

export function Failure({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "Something went wrong";
  const code = (error as { code?: number })?.code;
  if (code === ShellError.MethodNotFound) {
    return (
      <Notice title="Arrives in a later version">
        The core in this build does not serve this screen yet. The browser preview shows it with
        sample data.
      </Notice>
    );
  }
  if (code === ShellError.CoreUnavailable) {
    return <Notice title="The core is starting again">{message}</Notice>;
  }
  return <Notice title="The core refused this">{message}</Notice>;
}

/**
 * Content that folds open and shut. Height and opacity ease together; with
 * reduced motion it switches at once.
 */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const still = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="content"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: still ? 0 : 0.2, ease: [0.2, 0, 0, 1] }}
          style={{ overflow: "hidden" }}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
