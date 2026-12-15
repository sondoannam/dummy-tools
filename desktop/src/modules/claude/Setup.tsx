import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { cableFor } from "@/lib/cables";
import { ago } from "@/lib/format";
import type { CellState, SetupItem } from "@/lib/planned";
import { useProfiles, useRpc, useRpcAction } from "@/lib/queries";
import { useUi } from "@/shell/store";
import { Button, Failure, Jack, Loading, PageHeader } from "@/shell/ui";

const STATE_TEXT: Record<CellState, string> = {
  shared: "Shared",
  local: "Own copy",
  differs: "Differs from the shared copy",
  missing: "Not there",
};

function groups(items: SetupItem[]): [string, SetupItem[]][] {
  const map = new Map<string, SetupItem[]>();
  for (const item of items) map.set(item.group, [...(map.get(item.group) ?? []), item]);
  return [...map];
}

function Key() {
  const states: CellState[] = ["shared", "local", "differs", "missing"];
  return (
    <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-2">
      {states.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <Jack state={s} color="var(--ink-2)" label="" />
          {STATE_TEXT[s]}
        </span>
      ))}
    </p>
  );
}

export function Setup() {
  const { profiles } = useProfiles();
  const matrix = useRpc("claude.setup.matrix", {});
  const plan = useRpc("claude.plan", {});
  const client = useQueryClient();
  const toast = useUi((s) => s.toast);
  const toggle = useRpcAction("claude.setup.toggle", [
    "claude.setup.matrix",
    "claude.plan",
    "claude.status",
  ]);
  const apply = useRpcAction("claude.apply", [
    "claude.setup.matrix",
    "claude.plan",
    "claude.status",
    "claude.backups.list",
  ]);
  const capture = useRpcAction("claude.capture", ["claude.setup.matrix"]);
  const [showPlan, setShowPlan] = useState(true);

  if (matrix.isLoading) return <Loading />;
  if (matrix.error) return <Failure error={matrix.error} />;
  const data = matrix.data;
  if (!data) return null;
  const actions = plan.data?.applied ?? [];
  const source = data.captured?.from ?? profiles.find((p) => p.default)?.name ?? "main";

  return (
    <div>
      <PageHeader
        title="Setup"
        detail={
          data.captured
            ? `The shared setup was captured from ${data.captured.from} ${ago(data.captured.at)}.`
            : "Nothing captured yet."
        }
        actions={
          <>
            <Button
              disabled={capture.isPending}
              onClick={() =>
                capture.mutate(
                  { from: source },
                  { onSuccess: (r) => toast(`Captured ${r.copied.length} items from ${source}`) },
                )
              }
            >
              {capture.isPending ? "Capturing…" : `Capture from ${source}`}
            </Button>
            <Button
              variant="primary"
              disabled={actions.length === 0 || apply.isPending}
              onClick={() =>
                apply.mutate(
                  {},
                  {
                    onSuccess: (r) => {
                      toast(
                        `Applied ${r.applied.length} changes. Undo from Backups if you need to.`,
                        r.backups.join(", "),
                      );
                      void client.invalidateQueries({ queryKey: ["usage.list"] });
                    },
                  },
                )
              }
            >
              {apply.isPending
                ? "Applying…"
                : actions.length
                  ? `Apply ${actions.length} changes`
                  : "Everything is in step"}
            </Button>
          </>
        }
      />
      <div className="space-y-4 px-6 py-5">
        <Key />
        <div className="overflow-x-auto rounded-xl border border-line scrollbar-thin">
          <table className="w-full border-collapse">
            <caption className="sr-only">
              Which parts of the setup each profile shares. Select a cell to share or stop sharing.
            </caption>
            <thead>
              <tr className="border-b border-line bg-raised">
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">
                  Item
                </th>
                {profiles.map((p) => (
                  <th key={p.name} scope="col" className="w-28 px-2 py-2.5 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className="size-2.5 rounded-full"
                        style={{ background: cableFor(p.name, profiles) }}
                      />
                      {p.name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {groups(data.items).map(([group, items]) => (
              <tbody key={group} className="border-b border-line last:border-b-0">
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={profiles.length + 1}
                    className="px-4 pt-3 pb-1 text-left text-[12px] font-semibold text-ink-3"
                  >
                    {group}
                  </th>
                </tr>
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-hover">
                    <th scope="row" className="px-4 py-1.5 text-left font-normal">
                      <span className="font-semibold">{item.name}</span>
                      {item.note ? <span className="ml-2 text-ink-3">{item.note}</span> : null}
                    </th>
                    {profiles.map((p) => {
                      const state = item.cells[p.name] ?? "missing";
                      const shares =
                        state === "shared" || state === "differs" || state === "missing";
                      return (
                        <td key={p.name} className="px-2 py-1 text-center">
                          <button
                            type="button"
                            className="rounded-full p-1.5 hover:bg-press"
                            title={`${item.name} in ${p.name}: ${STATE_TEXT[state]}. Select to ${shares ? "keep an own copy" : "share it again"}.`}
                            onClick={() =>
                              toggle.mutate({ profile: p.name, item: item.id, share: !shares })
                            }
                          >
                            <Jack
                              state={state}
                              color={cableFor(p.name, profiles)}
                              label={`${item.name} in ${p.name}: ${STATE_TEXT[state]}`}
                            />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>

        <section aria-labelledby="plan" className="rounded-xl border border-line">
          <button
            type="button"
            id="plan"
            aria-expanded={showPlan}
            onClick={() => setShowPlan(!showPlan)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span className="font-bold">What Apply changes</span>
            <span className="text-ink-3">
              {actions.length === 0 ? "Nothing" : `${actions.length} changes`}
            </span>
          </button>
          {showPlan && actions.length > 0 ? (
            <ul className="border-t border-line px-4 py-2">
              {actions.map((a) => (
                <li key={`${a.profile}:${a.summary}`} className="flex gap-3 py-1">
                  <span
                    className="w-12 shrink-0 font-semibold"
                    style={{ color: cableFor(a.profile, profiles) }}
                  >
                    {a.profile}
                  </span>
                  <span className="font-mono text-[12.5px] text-ink-2">{a.summary}</span>
                </li>
              ))}
              <li className="pt-2 pb-1 text-[12px] text-ink-3">
                Each profile gets a backup first. Undo any apply from Backups.
              </li>
            </ul>
          ) : null}
        </section>
      </div>
    </div>
  );
}
