import { Check, Copy, LoaderCircle, SquareTerminal } from "lucide-react";
import { useState } from "react";
import { cableFor } from "@/lib/cables";
import { ago, clock } from "@/lib/format";
import { copyText, openTerminal } from "@/lib/os";
import { useProfiles, useRpc } from "@/lib/queries";
import { rpc } from "@/lib/rpc";
import { quitApp } from "@/lib/shell";
import { useUi } from "@/shell/store";
import { Button, Meter } from "@/shell/ui";

/** The menu bar popover: every profile's two limits, and the way back to work. */
export function TrayPopover({ onOpenApp }: { onOpenApp?: () => void }) {
  const { profiles } = useProfiles();
  const usage = useRpc("usage.list", {});
  const warnAt = useUi((s) => s.warnAt);
  const sessions = useRpc("claude.sessions.list", { limit: 1 });
  const last = sessions.data?.sessions[0];
  const rows = usage.data?.usage ?? [];
  const room = [...rows].sort((a, b) => (a.fiveHour?.used ?? 100) - (b.fiveHour?.used ?? 100))[0];
  const roomProfile = profiles.find((p) => p.name === room?.profile);
  const lastHot = rows.find(
    (u) => u.profile === last?.profile && (u.fiveHour?.used ?? 0) >= warnAt,
  );

  return (
    <div className="glass-popover w-[340px] overflow-hidden rounded-xl border border-line-strong bg-pane text-[13px] shadow-[0_16px_40px_rgba(0,0,0,0.22)]">
      <ul className="divide-y divide-line">
        {profiles.map((p) => {
          const u = rows.find((x) => x.profile === p.name);
          const five = u?.fiveHour?.used ?? null;
          const week = u?.week?.used ?? null;
          return (
            <li key={p.name} className="px-3.5 py-2.5">
              <div className="mb-1.5 flex items-center gap-2">
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ background: cableFor(p.name, profiles) }}
                />
                <span className="font-semibold">{p.name}</span>
                <span className="truncate text-ink-3">{p.label}</span>
                {u?.fiveHour?.resets && five !== null && five >= 75 ? (
                  <span className="ml-auto text-ink-2">resets {clock(u.fiveHour.resets)}</span>
                ) : null}
                <span
                  className={`flex gap-0.5 ${u?.fiveHour?.resets && five !== null && five >= 75 ? "" : "ml-auto"}`}
                >
                  <button
                    type="button"
                    title={`Open Claude Code with ${p.name}`}
                    aria-label={`Open Claude Code with ${p.name}`}
                    className="grid size-6 place-items-center rounded text-ink-3 hover:bg-raised hover:text-ink"
                    onClick={() =>
                      openTerminal({ profile: p.name, configDir: p.dir, isDefault: p.default })
                    }
                  >
                    <SquareTerminal size={14} aria-hidden />
                  </button>
                  <CopyShellLine name={p.name} />
                </span>
              </div>
              <div className="grid grid-cols-[3.2rem_minmax(0,1fr)_2.6rem] items-center gap-x-2 gap-y-1">
                <span className="text-ink-3">5 hours</span>
                <Meter value={five} height={6} label={`${p.name} 5-hour limit used`} />
                <span
                  className={`text-right font-semibold ${five !== null && five >= 90 ? "text-hot" : ""}`}
                >
                  {five === null ? "–" : `${five}%`}
                </span>
                <span className="text-ink-3">Week</span>
                <Meter value={week} height={6} label={`${p.name} weekly limit used`} />
                <span className="text-right font-semibold">{week === null ? "–" : `${week}%`}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {last ? (
        <div className="border-t border-line bg-raised px-3.5 py-2.5">
          <p className="truncate">
            <span className="text-ink-3">Last: </span>
            <span className="font-semibold">{last.title}</span>
          </p>
          <p className="text-ink-3">
            {last.profile}, {ago(last.updated)}
          </p>
          {lastHot && roomProfile && roomProfile.name !== last.profile ? (
            <Button
              size="sm"
              variant="primary"
              className="mt-2 w-full"
              onClick={() =>
                openTerminal({
                  profile: roomProfile.name,
                  configDir: roomProfile.dir,
                  isDefault: roomProfile.default,
                  cwd: last.cwd,
                  args: ["--resume", last.id, "--fork-session"],
                })
              }
            >
              Continue in {roomProfile.name}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="flex justify-between border-t border-line px-1.5 py-1.5">
        <Button size="sm" variant="quiet" onClick={onOpenApp}>
          Open dummie
        </Button>
        <Button size="sm" variant="quiet" onClick={() => void quitApp()}>
          Quit
        </Button>
      </div>
    </div>
  );
}

/** Copies the line that points a shell at this profile (`dummie claude env`). */
function CopyShellLine({ name }: { name: string }) {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const label = done ? "Copied" : `Copy the shell line for ${name}`;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={busy}
      className="grid size-6 place-items-center rounded text-ink-3 hover:bg-raised hover:text-ink active:scale-90 disabled:cursor-wait"
      onClick={async () => {
        setBusy(true);
        try {
          const { command } = await rpc("claude.env", { profile: name });
          if (await copyText(command)) {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        } catch {
          // The profile went away meanwhile; the list refreshes on its own.
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? (
        <LoaderCircle size={14} className="animate-spin" aria-hidden />
      ) : done ? (
        <Check size={14} aria-hidden />
      ) : (
        <Copy size={14} aria-hidden />
      )}
    </button>
  );
}
