import type { UsageView, UsageWindow } from "./planned";

/** A system notification to show once for one limit window. */
export interface Alert {
  /** Profile, window, reset time and level; mark them all sent once shown. */
  keys: string[];
  title: string;
  body: string;
}

const WINDOWS = [
  ["fiveHour", "5-hour"],
  ["week", "weekly"],
] as const;

function resetText(resets: string, now: Date): string {
  const at = new Date(resets);
  if (!resets || Number.isNaN(at.getTime())) return "Claude Code did not say when it resets.";
  const minutes = Math.max(0, Math.round((at.getTime() - now.getTime()) / 60_000));
  if (minutes < 60) return `It resets in ${minutes} min.`;
  if (minutes < 48 * 60) return `It resets in ${Math.round(minutes / 60)} h.`;
  return `It resets in ${Math.round(minutes / 1440)} days.`;
}

/**
 * The notifications due for the latest usage: one when a window passes `warnAt`,
 * one more when it is used up, each once per reset of that window. A window seen
 * first when already used up gets only the second one.
 */
export function alertsFor(
  usage: UsageView[],
  warnAt: number,
  sent: ReadonlySet<string>,
  now = new Date(),
): Alert[] {
  const out: Alert[] = [];
  for (const u of usage) {
    for (const [field, name] of WINDOWS) {
      const w: UsageWindow | null = u[field];
      if (!w || (w.resets && new Date(w.resets) <= now)) continue;
      const used = Math.round(w.used);
      const base = `${u.profile}:${field}:${w.resets}`;
      if (used >= 100) {
        if (sent.has(`${base}:full`)) continue;
        out.push({
          keys: [`${base}:warn`, `${base}:full`],
          title: `${u.profile} has used its ${name} limit`,
          body: `${resetText(w.resets, now)} Another profile can carry on with the conversation.`,
        });
      } else if (used >= warnAt) {
        if (sent.has(`${base}:warn`)) continue;
        out.push({
          keys: [`${base}:warn`],
          title: `${u.profile} is at ${used}% of its ${name} limit`,
          body: resetText(w.resets, now),
        });
      }
    }
  }
  return out;
}

/** Keys of windows that have reset are no longer needed; keep the list short. */
export function pruneSent(sent: Iterable<string>, now = new Date()): string[] {
  return [...sent]
    .filter((key) => {
      const resets = key.split(":").slice(2, -1).join(":");
      const at = new Date(resets);
      return Number.isNaN(at.getTime()) || at > now;
    })
    .slice(-200);
}

const pct = (w: UsageWindow | null) => (w ? `${Math.round(w.used)}%` : "–");

/** What the tray shows: a tooltip, a menu line per profile, and the busiest 5-hour share. */
export function traySummary(profiles: { name: string }[], usage: UsageView[], showTitle: boolean) {
  const lines = profiles.map((p) => {
    const u = usage.find((x) => x.profile === p.name);
    return `${p.name}  5h ${pct(u?.fiveHour ?? null)}  7d ${pct(u?.week ?? null)}`;
  });
  const busiest = Math.max(
    -1,
    ...usage.map((u) => (u.fiveHour ? Math.round(u.fiveHour.used) : -1)),
  );
  return {
    tooltip: ["dummie", ...lines].join("\n"),
    lines,
    title: showTitle && busiest >= 0 ? `${busiest}%` : null,
  };
}
