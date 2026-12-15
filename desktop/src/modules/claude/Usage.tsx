import { cableFor } from "@/lib/cables";
import type { UsageView } from "@/lib/planned";
import { useProfiles, useRpc, useRpcAction } from "@/lib/queries";
import { useUi } from "@/shell/store";
import { Button, Failure, Loading, PageHeader } from "@/shell/ui";
import { LimitMeter, ProfileName, usageSource } from "./parts";

/** The 5-hour window over the last three days, one bar per hour. */
function History({ usage, name }: { usage: UsageView; name: string }) {
  const h = usage.history.map((x) => ({ at: x.at, fiveHour: Math.round(x.fiveHour ?? 0) }));
  if (h.length === 0) return <p className="text-ink-3">No history yet</p>;
  const peak = Math.max(...h.map((x) => x.fiveHour));
  return (
    <figure className="m-0">
      <div
        className="flex h-24 items-end gap-px border-b border-line"
        role="img"
        aria-label={`${name}: 5-hour usage each hour over the last 3 days, highest ${peak}%`}
      >
        {h.map((x) => (
          <span
            key={x.at}
            className="flex-1 rounded-t-[1px]"
            title={`${new Date(x.at).toLocaleString(undefined, { weekday: "short", hour: "numeric" })}: ${x.fiveHour}%`}
            style={{
              height: `${Math.max(2, x.fiveHour)}%`,
              background:
                x.fiveHour >= 90
                  ? "var(--seg-hot)"
                  : x.fiveHour >= 75
                    ? "var(--seg-warn)"
                    : "var(--seg-on)",
              opacity: x.fiveHour >= 75 ? 1 : 0.55,
            }}
          />
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between text-[12px] text-ink-3">
        <span>3 days ago</span>
        <span>Now</span>
      </figcaption>
    </figure>
  );
}

/** Turn recording on or off; it changes the profile's status line setting. */
function Tracking({ name, on }: { name: string; on: boolean }) {
  const track = useRpcAction("usage.track", ["usage.list", "claude.setup.matrix", "claude.status"]);
  return (
    <div className="space-y-1.5">
      <Button
        size="sm"
        variant={on ? "quiet" : "primary"}
        disabled={track.isPending}
        onClick={() => track.mutate({ profile: name, on: !on })}
      >
        {on ? "Stop recording" : "Record usage"}
      </Button>
      {!on ? (
        <p className="text-[12px] text-ink-3">
          Claude Code then runs dummie as its status line, which notes the numbers and shows the
          status line you had.
        </p>
      ) : null}
      {track.error ? <p className="text-[12px] text-hot">{track.error.message}</p> : null}
    </div>
  );
}

export function Usage() {
  const { profiles } = useProfiles();
  const usage = useRpc("usage.list", {});
  const warnAt = useUi((s) => s.warnAt);
  const setWarnAt = useUi((s) => s.setWarnAt);

  if (usage.isLoading) return <Loading />;
  if (usage.error) return <Failure error={usage.error} />;

  return (
    <div>
      <PageHeader
        title="Usage"
        detail="Claude Code reports these numbers to its status line each time you use it. dummie keeps the last ones it saw."
      />
      <div className="divide-y divide-line px-6">
        {profiles.map((p) => {
          const u = usage.data?.usage.find((x) => x.profile === p.name);
          return (
            <section
              key={p.name}
              aria-label={`Usage of ${p.name}`}
              className="grid grid-cols-[minmax(0,15rem)_minmax(0,1fr)] gap-x-8 gap-y-4 py-5 max-[860px]:grid-cols-[minmax(0,1fr)]"
            >
              <div className="space-y-3">
                <ProfileName profile={p} color={cableFor(p.name, profiles)} />
                <LimitMeter title="5-hour limit" window={u?.fiveHour ?? null} />
                <LimitMeter title="Weekly limit" window={u?.week ?? null} long />
                <p className="text-[12px] text-ink-3">{usageSource(u)}</p>
                <Tracking name={p.name} on={!!u?.tracking} />
              </div>
              {u ? <History usage={u} name={p.name} /> : null}
            </section>
          );
        })}
      </div>
      <section aria-labelledby="alerts" className="mx-6 my-5 rounded-xl border border-line p-4">
        <h2 id="alerts" className="font-bold">
          Alerts
        </h2>
        <p className="mt-1 text-ink-2">
          Warn when a profile passes this share of a limit. The menu bar shows the warning, and a
          notification comes once per limit until it resets (turn it off in Settings).
        </p>
        <div className="mt-3 flex items-center gap-3">
          <input
            id="warn-at"
            type="range"
            min={50}
            max={100}
            step={5}
            value={warnAt}
            onChange={(e) => setWarnAt(Number(e.target.value))}
            className="w-64 accent-[var(--ink)]"
            aria-describedby="warn-at-value"
          />
          <label htmlFor="warn-at" id="warn-at-value" className="font-bold">
            {warnAt}%
          </label>
        </div>
      </section>
    </div>
  );
}
