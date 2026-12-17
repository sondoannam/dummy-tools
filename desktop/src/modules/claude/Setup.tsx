import type { ConnectorView } from "@core/rpc/protocol";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { cableFor } from "@/lib/cables";
import { ago } from "@/lib/format";
import { openConnectorsPage } from "@/lib/os";
import type { CellState, SetupItem } from "@/lib/planned";
import { useProfiles, useRpc, useRpcAction } from "@/lib/queries";
import { useUi } from "@/shell/store";
import { Button, Collapse, Failure, Jack, Loading, PageHeader } from "@/shell/ui";

const STATE_TEXT: Record<CellState, string> = {
  shared: "Shared",
  local: "Own copy",
  differs: "Differs from the shared copy",
  missing: "Not there",
};

/** What each state means for the next Apply. */
const STATE_HINT: Record<CellState, string> = {
  shared: "Uses the shared copy.",
  local: "Keeps its own. Apply leaves it alone.",
  differs: "Should share, but has its own version. Apply replaces it.",
  missing: "Should share, but has none yet. Apply adds it.",
};

const HELP_KEY = "dummie.setupHelp";

/** The three steps of Setup, open until someone folds them away. */
function HowItWorks({ source }: { source: string }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(HELP_KEY) !== "closed";
    } catch {
      return true;
    }
  });
  const toggle = () => {
    try {
      localStorage.setItem(HELP_KEY, open ? "closed" : "open");
    } catch {
      // Storage may be refused; the panel still folds for now.
    }
    setOpen(!open);
  };
  return (
    <section aria-labelledby="how-setup" className="rounded-xl border border-line bg-raised">
      <button
        type="button"
        id="how-setup"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="font-bold">How Setup works</span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`text-ink-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <Collapse open={open}>
        <ol className="grid grid-cols-3 gap-4 px-4 pb-4 max-[900px]:grid-cols-1">
          <li>
            <p className="font-semibold">1. Capture</p>
            <p className="text-[13px] text-ink-2">
              Copies the skills, agents, settings, MCP servers and plugins of {source} into one
              shared copy, plugins from your Claude account included. Capture again after you change
              them there.
            </p>
          </li>
          <li>
            <p className="font-semibold">2. Choose per profile</p>
            <p className="text-[13px] text-ink-2">
              Each cell says whether a profile uses the shared copy or keeps its own. Select a cell
              to switch it.
            </p>
          </li>
          <li>
            <p className="font-semibold">3. Apply</p>
            <p className="text-[13px] text-ink-2">
              Brings every profile in line with your choices. Each profile is backed up first, so
              Backups can undo it.
            </p>
          </li>
        </ol>
      </Collapse>
    </section>
  );
}

function groups(items: SetupItem[]): [string, SetupItem[]][] {
  const map = new Map<string, SetupItem[]>();
  for (const item of items) map.set(item.group, [...(map.get(item.group) ?? []), item]);
  return [...map];
}

function Key() {
  const states: CellState[] = ["shared", "local", "differs", "missing"];
  return (
    <p className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px] text-ink-2 max-[900px]:grid-cols-1">
      {states.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5" title={STATE_HINT[s]}>
          <Jack state={s} color="var(--ink-2)" label="" />
          <span>
            <span className="text-ink">{STATE_TEXT[s]}</span>: {STATE_HINT[s]}
          </span>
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
            ? `One setup for every profile. Last captured from ${data.captured.from} ${ago(data.captured.at)}.`
            : `One setup for every profile. Nothing captured yet: start with Capture from ${source}.`
        }
        actions={
          <>
            <Button
              busy={capture.isPending}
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
              disabled={actions.length === 0}
              busy={apply.isPending}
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
        <HowItWorks source={source} />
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
                      const busy =
                        toggle.isPending &&
                        toggle.variables?.profile === p.name &&
                        toggle.variables?.item === item.id;
                      return (
                        <td key={p.name} className="px-2 py-1 text-center">
                          <button
                            type="button"
                            aria-busy={busy || undefined}
                            disabled={toggle.isPending}
                            className="grid size-8 place-items-center rounded-full transition-[background-color,transform] duration-150 hover:bg-press active:scale-90 disabled:cursor-wait"
                            title={`${item.name} in ${p.name}: ${STATE_TEXT[state]}. Select to ${shares ? "keep an own copy" : "share it again"}.`}
                            onClick={() =>
                              toggle.mutate({ profile: p.name, item: item.id, share: !shares })
                            }
                          >
                            {busy ? (
                              <LoaderCircle
                                size={14}
                                className="animate-spin text-ink-3"
                                aria-label={`Changing ${item.name} in ${p.name}`}
                              />
                            ) : (
                              <Jack
                                state={state}
                                color={cableFor(p.name, profiles)}
                                label={`${item.name} in ${p.name}: ${STATE_TEXT[state]}`}
                              />
                            )}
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
            <span className="inline-flex items-center gap-2 text-ink-3">
              {actions.length === 0
                ? "Nothing, every profile matches"
                : `${actions.length} changes`}
              {actions.length > 0 ? (
                <ChevronDown
                  size={16}
                  aria-hidden
                  className={`transition-transform duration-200 ${showPlan ? "rotate-180" : ""}`}
                />
              ) : null}
            </span>
          </button>
          <Collapse open={showPlan && actions.length > 0}>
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
          </Collapse>
        </section>

        <LeftOut plugins={data.skippedPlugins ?? []} source={source} />
        <Connectors profiles={profiles.map((p) => p.name)} />
      </div>
    </div>
  );
}

/** Plugins of the captured profile that Setup does not share, so nothing goes missing quietly. */
function LeftOut({
  plugins,
  source,
}: {
  plugins: { id: string; reason: string }[];
  source: string;
}) {
  const [open, setOpen] = useState(false);
  if (plugins.length === 0) return null;
  return (
    <section aria-labelledby="left-out" className="rounded-xl border border-line">
      <button
        type="button"
        id="left-out"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="font-bold">Plugins of {source} that are not shared</span>
        <span className="inline-flex items-center gap-2 text-ink-3">
          {plugins.length}
          <ChevronDown
            size={16}
            aria-hidden
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      <Collapse open={open}>
        <ul className="border-t border-line px-4 py-2">
          {plugins.map((p) => (
            <li key={p.id} className="flex gap-3 py-1">
              <span className="w-64 shrink-0 truncate font-mono text-[12.5px]">{p.id}</span>
              <span className="text-ink-2">{p.reason}</span>
            </li>
          ))}
          <li className="pt-2 pb-1 text-[12px] text-ink-3">
            Turn a plugin on, or install it for your user rather than one project, then Capture
            again to share it.
          </li>
        </ul>
      </Collapse>
    </section>
  );
}

const CONNECTOR_TEXT: Record<ConnectorView["state"], string> = {
  connected: "Connected",
  "needs-auth": "Needs sign-in",
  failed: "Could not connect",
  other: "Added",
};

/**
 * Connectors added on claude.ai belong to that account, so Setup cannot copy them.
 * This lists which account has which, so the missing ones can be connected by hand.
 */
function Connectors({ profiles }: { profiles: string[] }) {
  const check = useRpcAction("claude.setup.connectors");
  const result = check.data?.profiles;
  const byProfile = new Map((result ?? []).map((r) => [r.profile, r]));
  const columns = result
    ? [...profiles, ...result.map((r) => r.profile).filter((p) => !profiles.includes(p))]
    : [];
  const names = [
    ...new Set((result ?? []).flatMap((r) => (r.connectors ?? []).map((c) => c.name))),
  ].sort((a, b) => a.localeCompare(b));
  const failed = (result ?? []).filter((r) => !r.connectors);
  const missing = names.reduce(
    (n, name) =>
      n +
      columns.filter((p) => {
        const list = byProfile.get(p)?.connectors;
        return list && !list.some((c) => c.name === name);
      }).length,
    0,
  );

  return (
    <section aria-labelledby="connectors" className="rounded-xl border border-line px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[60ch]">
          <h2 id="connectors" className="font-bold">
            Connectors from claude.ai
          </h2>
          <p className="mt-1 text-[13px] text-ink-2">
            Gmail, Drive and other connectors you add on claude.ai belong to that account, and their
            sign-in stays with claude.ai, so Setup cannot copy them. Check which accounts lack one,
            then connect it on claude.ai while signed in to that account.
          </p>
        </div>
        <div className="flex gap-2">
          <Button busy={check.isPending} onClick={() => check.mutate({})}>
            {check.isPending ? "Checking…" : result ? "Check again" : "Check accounts"}
          </Button>
          <Button onClick={() => openConnectorsPage()}>Open claude.ai connectors</Button>
        </div>
      </div>
      {check.isPending && !result && (
        <p className="mt-2 text-[12px] text-ink-3">
          Claude Code checks each connector, so this can take a minute.
        </p>
      )}
      {check.error && <p className="mt-2 text-[13px] text-hot">{String(check.error)}</p>}
      {failed.length > 0 && (
        <ul className="mt-3 text-[13px] text-hot">
          {failed.map((r) => (
            <li key={r.profile}>
              Could not check {r.profile}: {r.error ?? "unknown error"}
            </li>
          ))}
        </ul>
      )}
      {result && names.length === 0 && failed.length < result.length && (
        <p className="mt-3 text-[13px] text-ink-2">
          {failed.length === 0
            ? "No account has a claude.ai connector yet."
            : "None of the accounts checked has a claude.ai connector yet."}
        </p>
      )}
      {result && names.length > 0 && (
        <>
          <p className="mt-3 text-[13px] text-ink-2">
            {missing > 0
              ? `${missing} ${missing === 1 ? "connector is" : "connectors are"} missing across your accounts.`
              : failed.length === 0
                ? "Every account has the same connectors."
                : "Every account checked has the same connectors."}
          </p>
          <div className="mt-2 overflow-x-auto scrollbar-thin">
            <table className="w-full border-collapse text-[13px]">
              <caption className="sr-only">Which claude.ai connectors each profile has</caption>
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 text-left font-semibold">
                    Connector
                  </th>
                  {columns.map((p) => {
                    const r = byProfile.get(p);
                    return (
                      <th
                        key={p}
                        scope="col"
                        className="px-3 py-2 text-left font-semibold"
                        title={r?.error}
                      >
                        {p}
                        {r && !r.connectors && (
                          <span className="block font-normal text-ink-3">could not check</span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {names.map((name) => (
                  <tr key={name} className="border-b border-line last:border-0">
                    <th scope="row" className="py-1.5 pr-4 text-left font-normal">
                      {name}
                    </th>
                    {columns.map((p) => {
                      const list = byProfile.get(p)?.connectors;
                      const c = list?.find((x) => x.name === name);
                      const text = !list ? "?" : c ? CONNECTOR_TEXT[c.state] : "Not added";
                      const tone = !list
                        ? "text-ink-3"
                        : !c
                          ? "font-semibold text-warn"
                          : c.state === "connected"
                            ? "text-ink-2"
                            : "text-warn";
                      return (
                        <td key={p} className={`px-3 py-1.5 ${tone}`}>
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
