import { Link } from "@tanstack/react-router";
import { clock, until } from "@/lib/format";
import type { UsageView, UsageWindow } from "@/lib/planned";
import { Meter, Plug } from "@/shell/ui";

export interface ProfileRow {
  name: string;
  dir: string;
  default: boolean;
  label?: string;
  /** The account it is signed in to, as Claude Code records it. */
  account?: string;
}

/** The profile's name with its cable colour, and its label if it has one. */
export function ProfileName({
  profile,
  color,
  showLabel = true,
}: {
  profile: Pick<ProfileRow, "name" | "label">;
  color: string;
  showLabel?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <Plug color={color} />
      <span className="font-semibold">{profile.name}</span>
      {showLabel && profile.label ? <span className="text-ink-3">{profile.label}</span> : null}
    </span>
  );
}

function resetText(w: UsageWindow, long: boolean): string {
  if (!w.resets) return "Reset time not reported";
  const d = new Date(w.resets);
  const day = long ? `${d.toLocaleDateString(undefined, { weekday: "short" })} ` : "";
  return `Resets ${day}${clock(w.resets)}, ${until(w.resets)}`;
}

/** One limit: its name, how much is used, the meter and when it resets. */
export function LimitMeter({
  title,
  window,
  long = false,
  compact = false,
}: {
  title: string;
  window: UsageWindow | null;
  long?: boolean;
  compact?: boolean;
}) {
  const value = window?.used ?? null;
  const tone =
    value === null
      ? "text-ink-3"
      : value >= 90
        ? "text-hot"
        : value >= 75
          ? "text-warn"
          : "text-ink";
  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-ink-2">{title}</span>
        <span
          className={`font-bold ${compact ? "text-[14px]" : "text-[22px] leading-none"} ${tone}`}
        >
          {value === null ? "–" : `${Math.round(value)}%`}
        </span>
      </div>
      <Meter value={value} label={`${title} used`} height={compact ? 6 : 10} />
      {!compact ? (
        <p className="text-[12px] text-ink-3">{window ? resetText(window, long) : "No data yet"}</p>
      ) : null}
    </div>
  );
}

/** "Seen 4m ago" or a hint when Claude Code has not reported usage for this profile. */
export function usageSource(u: UsageView | undefined): string {
  if (!u?.seen) {
    return u?.tracking
      ? "Waiting for Claude Code: the numbers come after its first reply in a session"
      : "Not recorded yet";
  }
  const mins = (Date.now() - Date.parse(u.seen)) / 60_000;
  if (mins < 60) return `Updated ${Math.max(1, Math.round(mins))}m ago`;
  return `Updated ${Math.round(mins / 60)}h ago, from the last time you used it`;
}

export function PendingLink({ count }: { count: number }) {
  if (count === 0) return <span className="text-good">In step with the shared setup</span>;
  return (
    <Link to="/setup" className="font-semibold text-warn underline-offset-2 hover:underline">
      {count === 1 ? "1 change waiting" : `${count} changes waiting`}
    </Link>
  );
}
