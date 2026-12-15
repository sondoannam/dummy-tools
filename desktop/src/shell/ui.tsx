import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { CellState } from "@/lib/planned";
import { ShellError } from "@/lib/rpc";

type Variant = "primary" | "plain" | "quiet" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-pane hover:opacity-90 active:opacity-80",
  plain: "border border-line-strong bg-pane text-ink hover:bg-hover active:bg-press",
  quiet: "text-ink-2 hover:bg-hover hover:text-ink active:bg-press",
  danger: "border border-line-strong text-hot hover:bg-hover active:bg-press",
};

export function Button({
  variant = "plain",
  size = "md",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  const sizes = size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-8 px-3";
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-semibold whitespace-nowrap disabled:pointer-events-none disabled:opacity-45 ${sizes} ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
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
