import { Link } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/os";
import { Button, Notice } from "@/shell/ui";
import { Trend } from "./charts";
import { formatTime, sizeFor } from "./engine";
import { tableName } from "./modes";
import { SchulteHeader, TRAIN_PATH } from "./parts";
import {
  configKey,
  exportHistory,
  type Kind,
  levelOf,
  sameConfig,
  standing,
  streak,
  tablesToday,
  useFocus,
} from "./store";

const SHOWN = 30;

const when = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function SchulteHistory() {
  const results = useFocus((s) => s.results);
  const setup = useFocus((s) => s.setup);
  const forget = useFocus((s) => s.forget);

  // Every kind of table played, the latest played first.
  const kinds: Kind[] = [];
  for (const r of [...results].reverse()) {
    if (!kinds.some((k) => configKey(k) === configKey(r))) kinds.push(r);
  }
  const [picked, setPicked] = useState<string | null>(null);
  const playing = configKey({ ...setup, size: sizeFor(setup.mode, setup.size) });
  const current =
    kinds.find((k) => configKey(k) === picked) ??
    kinds.find((k) => configKey(k) === playing) ??
    kinds[0];

  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const clearTimer = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(copyTimer.current);
      window.clearTimeout(clearTimer.current);
    },
    [],
  );

  if (!current) {
    return (
      <div className="flex h-full flex-col">
        <SchulteHeader />
        <Notice
          title="No tables yet"
          action={
            <Link to={TRAIN_PATH} className="font-semibold underline-offset-2 hover:underline">
              Play your first table
            </Link>
          }
        >
          Your times show here after each table, compared only with your own.
        </Notice>
      </div>
    );
  }

  const same = sameConfig(results, current);
  const mark = standing(results, current);
  const days = streak(results);

  return (
    <div className="flex h-full flex-col">
      <SchulteHeader />
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
        <dl className="grid max-w-2xl grid-cols-3 gap-3">
          <Stat label="Days in a row" value={String(days)} />
          <Stat label="Tables today" value={String(tablesToday(results))} />
          <Stat label="Tables in all" value={String(results.length)} />
        </dl>

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1 font-semibold">Table</legend>
          <div className="flex flex-wrap gap-1.5">
            {kinds.map((k) => {
              const on = configKey(k) === configKey(current);
              return (
                <button
                  key={configKey(k)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(configKey(k))}
                  className={`rounded-full border px-3 py-1 text-[13px] ${
                    on
                      ? "border-ink bg-ink font-semibold text-pane"
                      : "border-line-strong hover:bg-hover"
                  }`}
                >
                  {tableName(k.mode, k.size, levelOf(k))}
                </button>
              );
            })}
          </div>
        </fieldset>

        <section aria-label="Times" className="max-w-2xl">
          <h2 className="mb-1 font-semibold">Your last {Math.min(SHOWN, same.length)} times</h2>
          <p className="mb-3 text-ink-2">
            Best {mark.best === null ? "none yet" : formatTime(mark.best)}
            {mark.recent === null ? "" : `, median of the last ten ${formatTime(mark.recent)}`}.
          </p>
          <Trend times={same.slice(-SHOWN).map((r) => r.durationMs)} best={mark.best} />
        </section>

        <section aria-label="Recent tables" className="max-w-2xl">
          <h2 className="mb-2 font-semibold">Recent tables</h2>
          <table className="w-full border-collapse text-left">
            <thead className="text-[13px] text-ink-3">
              <tr>
                <th className="border-b border-line py-1.5 font-normal">When</th>
                <th className="border-b border-line py-1.5 text-right font-normal">Time</th>
                <th className="border-b border-line py-1.5 text-right font-normal">Mistakes</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {same
                .slice(-10)
                .reverse()
                .map((r) => (
                  <tr key={r.id}>
                    <td className="border-b border-line py-1.5">{when.format(new Date(r.at))}</td>
                    <td className="border-b border-line py-1.5 text-right">
                      {formatTime(r.durationMs)}
                      {r.durationMs === mark.best ? (
                        <span className="ml-2 text-[12px] text-good">best</span>
                      ) : null}
                    </td>
                    <td className="border-b border-line py-1.5 text-right">{r.errors}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>

        <div className="flex max-w-2xl flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button
            onClick={async () => {
              if (await copyText(exportHistory(results))) {
                setCopied(true);
                window.clearTimeout(copyTimer.current);
                copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
              }
            }}
          >
            {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
            {copied ? "Copied" : "Copy all as JSON"}
          </Button>
          <Button
            variant="danger"
            className="ml-auto"
            onClick={() => {
              if (confirming) {
                window.clearTimeout(clearTimer.current);
                forget();
                setConfirming(false);
                setPicked(null);
                return;
              }
              setConfirming(true);
              window.clearTimeout(clearTimer.current);
              clearTimer.current = window.setTimeout(() => setConfirming(false), 4000);
            }}
          >
            {confirming ? "Press again to clear every table" : "Clear history"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-raised px-3 py-2">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd className="m-0 text-[22px] font-bold tabular-nums">{value}</dd>
    </div>
  );
}
