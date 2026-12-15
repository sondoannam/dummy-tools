import { Link } from "@tanstack/react-router";
import { MoreHorizontal, Plus, TerminalSquare } from "lucide-react";
import { cableFor } from "@/lib/cables";
import { ago, clock, folder } from "@/lib/format";
import { openTerminal } from "@/lib/os";
import type { UsageView } from "@/lib/planned";
import { useProfiles, useRpc } from "@/lib/queries";
import { useUi } from "@/shell/store";
import { Button, Failure, Loading, Notice, PageHeader } from "@/shell/ui";
import { LimitMeter, PendingLink, ProfileName, type ProfileRow, usageSource } from "./parts";

/** The profile with the most room in its 5-hour window, other than `not`. */
function roomiest(usage: UsageView[], not: string): UsageView | undefined {
  return usage
    .filter((u) => u.profile !== not && u.fiveHour)
    .sort((a, b) => (a.fiveHour?.used ?? 100) - (b.fiveHour?.used ?? 100))[0];
}

function Strip({
  profile,
  color,
  usage,
  pending,
}: {
  profile: ProfileRow;
  color: string;
  usage?: UsageView;
  pending: number;
}) {
  return (
    <section aria-label={`Profile ${profile.name}`} className="flex flex-col gap-4 bg-pane p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <ProfileName profile={profile} color={color} />
          {profile.default ? <span className="text-[12px] text-ink-3">Default</span> : null}
        </div>
        <p className="mt-0.5 truncate font-mono text-[12px] text-ink-3" title={profile.dir}>
          {profile.dir.replace(/^\/Users\/[^/]+|^\/home\/[^/]+/, "~")}
        </p>
      </div>
      <LimitMeter title="5-hour limit" window={usage?.fiveHour ?? null} />
      <LimitMeter title="Weekly limit" window={usage?.week ?? null} long />
      <p className="text-[12px] text-ink-3">{usageSource(usage)}</p>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
        <PendingLink count={pending} />
        <div className="flex gap-1">
          <Button
            size="sm"
            onClick={() =>
              openTerminal({
                profile: profile.name,
                configDir: profile.dir,
                isDefault: profile.default,
              })
            }
          >
            <TerminalSquare size={14} aria-hidden />
            Open
          </Button>
          <Button size="sm" variant="quiet" aria-label={`More for ${profile.name}`}>
            <MoreHorizontal size={15} />
          </Button>
        </div>
      </div>
    </section>
  );
}

export function Overview() {
  const { profiles, isLoading, error } = useProfiles();
  const usage = useRpc("usage.list", {});
  const warnAt = useUi((s) => s.warnAt);
  const status = useRpc("claude.status", {});
  const sessions = useRpc("claude.sessions.list", { limit: 6 });

  if (isLoading) return <Loading />;
  if (error) return <Failure error={error} />;
  if (profiles.length === 0) {
    return (
      <Notice
        title="Add your first profile"
        action={
          <Link to="/profiles">
            <Button variant="primary">
              <Plus size={15} aria-hidden /> Add a profile
            </Button>
          </Link>
        }
      >
        A profile is one Claude Code account with its own folder. dummie shares your skills, agents
        and settings across them.
      </Notice>
    );
  }

  const rows = usage.data?.usage ?? [];
  const hot = rows.find((u) => (u.fiveHour?.used ?? 0) >= warnAt);
  const room = hot ? roomiest(rows, hot.profile) : undefined;
  const last = sessions.data?.sessions.find((s) => s.profile === hot?.profile);
  const roomProfile = profiles.find((p) => p.name === room?.profile);

  return (
    <div>
      <PageHeader
        title="Overview"
        detail={`${profiles.length} profiles on this computer`}
        actions={
          <Link to="/profiles">
            <Button>
              <Plus size={15} aria-hidden /> Add profile
            </Button>
          </Link>
        }
      />
      <div className="space-y-6 px-6 py-5">
        {hot?.fiveHour && room && roomProfile ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-strong bg-raised px-4 py-3">
            <p className="max-w-[70ch]">
              <strong>{hot.profile}</strong> has used {Math.round(hot.fiveHour.used)}% of its 5-hour
              limit, which resets at {clock(hot.fiveHour.resets)}.{" "}
              {last ? (
                <>
                  You can carry on <q>{last.title}</q> in <strong>{room.profile}</strong>, which has
                  used {Math.round(room.fiveHour?.used ?? 0)}%.
                </>
              ) : (
                <>
                  <strong>{room.profile}</strong> has the most room.
                </>
              )}
            </p>
            <Button
              variant="primary"
              onClick={() =>
                openTerminal({
                  profile: roomProfile.name,
                  configDir: roomProfile.dir,
                  isDefault: roomProfile.default,
                  cwd: last?.cwd,
                  args: last ? ["--resume", last.id, "--fork-session"] : [],
                })
              }
            >
              Continue in {room.profile}
            </Button>
          </div>
        ) : null}

        <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-px overflow-hidden rounded-xl border border-line bg-line">
          {profiles.map((p) => (
            <Strip
              key={p.name}
              profile={p}
              color={cableFor(p.name, profiles)}
              usage={rows.find((u) => u.profile === p.name)}
              pending={status.data?.profiles.find((s) => s.name === p.name)?.pending.length ?? 0}
            />
          ))}
        </div>

        <section aria-labelledby="recent">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id="recent" className="text-[16px] font-bold">
              Recent conversations
            </h2>
            <Link
              to="/conversations"
              className="text-ink-2 underline-offset-2 hover:text-ink hover:underline"
            >
              All conversations
            </Link>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {(sessions.data?.sessions ?? []).map((s) => {
              const p = profiles.find((x) => x.name === s.profile);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  <span className="flex min-w-[16rem] flex-1 items-center gap-2.5">
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: cableFor(s.profile, profiles) }}
                    />
                    <span className="truncate font-semibold">{s.title}</span>
                  </span>
                  <span className="w-32 truncate text-ink-2">{folder(s.cwd)}</span>
                  <span className="w-14 text-ink-2">{s.profile}</span>
                  <span className="w-16 text-right text-ink-3">{ago(s.updated)}</span>
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() =>
                      p &&
                      openTerminal({
                        profile: p.name,
                        configDir: p.dir,
                        isDefault: p.default,
                        cwd: s.cwd,
                        args: ["--resume", s.id],
                      })
                    }
                  >
                    Resume
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
