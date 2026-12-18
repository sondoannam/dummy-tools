import { Link } from "@tanstack/react-router";
import { Play, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Kbd } from "@/shell/ui";
import { Board } from "./Board";
import { type Bar, SplitBars, ZoneMap } from "./charts";
import {
  type Cell,
  formatTime,
  MAX_SIZE,
  MIN_SIZE,
  MODES,
  makeBoard,
  press,
  type Run,
  sizeFor,
  splits,
  startRun,
  targetCell,
  zoneTimes,
} from "./engine";
import { LEVEL_INFO, MODE_INFO, tableName } from "./modes";
import { HISTORY_PATH, SchulteHeader, segment } from "./parts";
import {
  LEVELS,
  levelOf,
  type Result,
  type Standing,
  standing,
  useFocus,
  useSaving,
} from "./store";

type Phase =
  | { kind: "ready" }
  | { kind: "countdown"; count: number }
  | { kind: "playing" }
  | {
      kind: "finished";
      result: Result;
      before: Standing;
      bars: Bar[];
      zones: (number | null)[];
    };

const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i);
const COUNT_FROM = 3;
const BEAT_MS = 600;

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName))
  );
}

export function Schulte() {
  const setup = useFocus((s) => s.setup);
  const setSetup = useFocus((s) => s.setSetup);
  const record = useFocus((s) => s.record);
  const results = useFocus((s) => s.results);
  const size = sizeFor(setup.mode, setup.size);
  const easy = setup.level === "easy";

  const [phase, setPhase] = useState<Phase>({ kind: "ready" });
  const [run, setRunState] = useState<Run | null>(null);
  const [miss, setMiss] = useState<number | null>(null);
  const live = useRef<Run | null>(null);
  const startedAt = useRef(0);
  const missTimer = useRef<number | undefined>(undefined);

  const setRun = (next: Run | null) => {
    live.current = next;
    setRunState(next);
  };

  // The level a table started with, so a change during the countdown cannot relabel it.
  const startedLevel = useRef(setup.level);

  const start = () => {
    startedLevel.current = setup.level;
    setRun(startRun(makeBoard(setup.mode, size)));
    setMiss(null);
    setPhase({ kind: "countdown", count: COUNT_FROM });
  };

  const stop = () => {
    setRun(null);
    setMiss(null);
    setPhase({ kind: "ready" });
  };

  const finish = (done: Run) => {
    const each = splits(done.hits);
    const result: Result = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      mode: done.board.mode,
      size: done.board.size,
      level: startedLevel.current,
      seed: done.board.seed,
      durationMs: Math.round(done.hits.at(-1)?.at ?? 0),
      errors: done.errors,
      splits: each.map((ms) => Math.round(ms)),
      positions: done.hits.map((h) => h.index),
    };
    const before = standing(useFocus.getState().results, result);
    record(result);
    const cells = new Map(done.board.cells.map((c) => [c.id, c]));
    const bars = done.board.order.map((id, i) => {
      const cell = cells.get(id);
      const label = cell?.label ?? id;
      return {
        id,
        label: done.board.mode === "redblack" ? `${inkMark(cell)}${label}` : label,
        ms: each[i] ?? 0,
      };
    });
    setPhase({
      kind: "finished",
      result,
      before,
      bars,
      zones: zoneTimes(done.hits, done.board.size),
    });
  };

  const onPress = (index: number) => {
    const current = live.current;
    if (phase.kind !== "playing" || !current) return;
    const { run: next, result } = press(current, index, performance.now() - startedAt.current);
    setRun(next);
    if (result === "miss") {
      setMiss(index);
      window.clearTimeout(missTimer.current);
      missTimer.current = window.setTimeout(() => setMiss(null), 300);
    } else if (result === "done") {
      finish(next);
    }
  };

  // The count before the grid shows. The clock starts when the grid appears.
  useEffect(() => {
    if (phase.kind !== "countdown") return;
    const id = window.setTimeout(() => {
      if (phase.count > 1) {
        setPhase({ kind: "countdown", count: phase.count - 1 });
      } else {
        startedAt.current = performance.now();
        setPhase({ kind: "playing" });
      }
    }, BEAT_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => () => window.clearTimeout(missTimer.current), []);

  // Space or Enter starts a table; Escape stops one. The latest handler sits in a ref so
  // the listener is added once.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    // A dialog over the screen, like the palette, has already used this key.
    if (e.defaultPrevented) return;
    const playing = phase.kind === "countdown" || phase.kind === "playing";
    if (e.key === "Escape" && playing) {
      e.preventDefault();
      stop();
    } else if ((e.key === " " || e.key === "Enter") && !playing && !typing(e.target)) {
      e.preventDefault();
      start();
    }
  };
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const busy = phase.kind === "countdown" || phase.kind === "playing";
  const best = standing(results, { mode: setup.mode, size, level: setup.level }).best;
  const next = run ? targetCell(run) : null;
  const found = new Set(run ? run.board.order.slice(0, run.step) : []);

  return (
    <div className="flex h-full flex-col">
      <SchulteHeader />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,280px)_minmax(0,1fr)] max-[860px]:grid-cols-[minmax(0,1fr)]">
        <form
          className="overflow-y-auto border-r border-line px-6 py-5"
          onSubmit={(e) => e.preventDefault()}
        >
          <fieldset disabled={busy} className="m-0 min-w-0 space-y-5 border-0 p-0">
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1 font-semibold">Table</legend>
              <div className="space-y-1">
                {MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={setup.mode === m}
                    onClick={() => setSetup({ mode: m })}
                    className={`block w-full rounded-md border px-3 py-2 text-left disabled:opacity-60 ${
                      setup.mode === m
                        ? "border-ink bg-raised"
                        : "border-transparent hover:bg-hover"
                    }`}
                  >
                    <span className="block font-semibold">{MODE_INFO[m].title}</span>
                    <span className="block text-[13px] text-ink-2">{MODE_INFO[m].hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1 font-semibold">Grid</legend>
              <div className="inline-flex overflow-hidden rounded-md border border-line-strong">
                {SIZES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={size === n}
                    disabled={sizeFor(setup.mode, n) !== n}
                    onClick={() => setSetup({ size: n })}
                    className={segment(size === n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {setup.mode === "redblack" ? (
                <p className="mt-1 text-[13px] text-ink-3">This table is always 7 × 7.</p>
              ) : null}
            </fieldset>

            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1 font-semibold">Level</legend>
              <div className="inline-flex overflow-hidden rounded-md border border-line-strong">
                {LEVELS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={setup.level === l}
                    onClick={() => setSetup({ level: l })}
                    className={segment(setup.level === l)}
                  >
                    {LEVEL_INFO[l].title}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[13px] text-ink-3">{LEVEL_INFO[setup.level].hint}</p>
            </fieldset>

            <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
              <legend className="mb-1 font-semibold">Show</legend>
              <Option
                checked={setup.fixation}
                onChange={(fixation) => setSetup({ fixation })}
                label="A dot in the centre"
              />
              <Option
                checked={setup.showClock}
                onChange={(showClock) => setSetup({ showClock })}
                label="The clock while playing"
              />
            </fieldset>
          </fieldset>
        </form>

        <section aria-label="Table" className="flex min-h-0 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
            <span className="font-semibold" aria-live="polite">
              {phase.kind === "playing" && startedLevel.current === "easy" && next ? (
                <>
                  Find{" "}
                  <span className={`font-mono ${next.ink === "red" ? "text-hot" : ""}`}>
                    {next.ink === "red" ? `red ${next.label}` : next.label}
                  </span>
                </>
              ) : (
                tableName(setup.mode, size, setup.level)
              )}
            </span>
            <span className="flex items-center gap-3">
              {phase.kind === "playing" && setup.showClock ? (
                <Clock since={startedAt.current} />
              ) : null}
              {busy ? (
                <Button variant="quiet" size="sm" onClick={stop}>
                  <Square size={13} aria-hidden />
                  Stop <Kbd>Esc</Kbd>
                </Button>
              ) : null}
            </span>
          </div>

          <div className="flex min-h-0 flex-1 overflow-auto p-6">
            {phase.kind === "ready" ? (
              <Ready best={best} easy={easy} onStart={start} />
            ) : phase.kind === "countdown" ? (
              <p
                className="m-auto text-[72px] font-bold tabular-nums text-ink-2"
                aria-live="assertive"
              >
                {phase.count}
              </p>
            ) : phase.kind === "playing" && run ? (
              <div className="m-auto shrink-0" style={{ width: "min(100%, 68vh)" }}>
                <Board
                  board={run.board}
                  found={found}
                  markFound={startedLevel.current === "easy"}
                  fixation={setup.fixation}
                  miss={miss}
                  onPress={onPress}
                />
              </div>
            ) : phase.kind === "finished" ? (
              <Finished
                result={phase.result}
                before={phase.before}
                bars={phase.bars}
                zones={phase.zones}
                onAgain={start}
              />
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}

function Option({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[var(--ink)]"
      />
      {label}
    </label>
  );
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, []);
  return <span className="font-mono tabular-nums text-ink-2">{formatTime(now - since)}</span>;
}

function Ready({
  best,
  easy,
  onStart,
}: {
  best: number | null;
  easy: boolean;
  onStart: () => void;
}) {
  return (
    <div className="m-auto max-w-md text-center">
      <p className="text-[16px] font-semibold">Rest your eyes on the centre</p>
      <p className="mt-1 text-ink-2">
        Find each one in order with your side vision, as fast as you can.{" "}
        {easy
          ? "What to find shows above the grid, and found ones fade."
          : "Keep the count in your head: nothing on the grid changes as you go."}{" "}
        A wrong press counts as a mistake and the clock keeps running; your time shows at the end.
      </p>
      <div className="mt-5 flex items-center justify-center gap-2">
        <Button variant="primary" onClick={onStart}>
          <Play size={15} aria-hidden />
          Start
        </Button>
        <span className="text-ink-3">
          or press <Kbd>Space</Kbd>
        </span>
      </div>
      <p className="mt-4 text-[13px] text-ink-3">
        {best === null ? "No time on this table yet." : `Your best here: ${formatTime(best)}.`}
      </p>
      <p className="mt-6 text-[13px] text-ink-3">
        Schulte tables train fast visual search. A few make a good warm-up before deep work; there
        is no evidence they raise focus on their own, so your times are compared only with yours.
      </p>
    </div>
  );
}

/** How this table went next to the player's earlier ones of the same kind. */
export function verdict(result: Result, before: Standing): string {
  if (before.best === null) {
    const name = tableName(result.mode, result.size, levelOf(result));
    return `Your first ${name}. This is the time to beat.`;
  }
  if (result.durationMs < before.best) {
    return `New best, ${formatTime(before.best - result.durationMs)} faster than before.`;
  }
  const recent =
    before.recent === null ? "" : ` The median of your last ten is ${formatTime(before.recent)}.`;
  return `${formatTime(result.durationMs - before.best)} over your best of ${formatTime(before.best)}.${recent}`;
}

function Finished({
  result,
  before,
  bars,
  zones,
  onAgain,
}: {
  result: Result;
  before: Standing;
  bars: Bar[];
  zones: (number | null)[];
  onAgain: () => void;
}) {
  const unsaved = useSaving((s) => s.failed);
  const mistakes =
    result.errors === 0 ? "No mistakes" : `${result.errors} ${plural(result.errors)}`;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 self-start">
      <div aria-live="polite">
        <p className="text-[44px] leading-none font-bold tabular-nums">
          {formatTime(result.durationMs)}
        </p>
        <p className="mt-2 text-ink-2">
          {mistakes}. {verdict(result, before)}
        </p>
        {unsaved ? (
          <p className="mt-2 text-warn">
            This device could not save the table, so it will be gone from your history once Dummie
            closes.
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={onAgain}>
          <RotateCcw size={15} aria-hidden />
          Again
        </Button>
        <span className="text-ink-3">
          or press <Kbd>Space</Kbd>
        </span>
        <Link to={HISTORY_PATH} className="ml-auto text-ink-2 underline-offset-2 hover:underline">
          See your history
        </Link>
      </div>
      <section aria-label="Time per find">
        <h2 className="mb-2 font-semibold">Time per find</h2>
        <SplitBars bars={bars} />
      </section>
      <section aria-label="Where the eye took longest">
        <h2 className="mb-1 font-semibold">Where your eyes took longest</h2>
        <p className="mb-2 text-[13px] text-ink-2">
          Each square is a place on the grid; the darker, the longer finds there took.
        </p>
        <ZoneMap zones={zones} size={result.size} />
      </section>
    </div>
  );
}

function inkMark(cell: Cell | undefined) {
  return cell?.ink === "red" ? "R" : "B";
}

function plural(errors: number) {
  return errors === 1 ? "mistake" : "mistakes";
}
