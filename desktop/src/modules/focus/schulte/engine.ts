/**
 * The Schulte table: a grid of shuffled symbols that the player finds in order, as
 * fast as they can. Pure functions only, so the screens and the tests share them.
 *
 * Modes:
 * - classic: numbers from 1 up.
 * - reverse: numbers from the highest down to 1.
 * - letters: letters from A on (grids up to 5 × 5).
 * - redblack: Gorbov's red and black table, 7 × 7. Black 1 to 25 go up and red 24
 *   to 1 go down, taken in turn: black 1, red 24, black 2, red 23 … black 25.
 * - reshuffle: classic, but the grid shuffles again after every correct find.
 */

export const MODES = ["classic", "reverse", "letters", "redblack", "reshuffle"] as const;
export type Mode = (typeof MODES)[number];

export const MIN_SIZE = 3;
export const MAX_SIZE = 7;
/** Gorbov's table is always 7 × 7: 25 black and 24 red numbers. */
export const REDBLACK_SIZE = 7;
/** Letters run A to Y on a 5 × 5 grid; larger grids would run out of letters. */
export const MAX_LETTERS_SIZE = 5;

export type Ink = "plain" | "red";

export interface Cell {
  /** Unique within a board, for example "k7" for black 7 and "r7" for red 7. */
  id: string;
  label: string;
  ink: Ink;
}

export interface Board {
  mode: Mode;
  size: number;
  /** Cells in reading order, row by row. */
  cells: Cell[];
  /** Cell ids in the order the player finds them. */
  order: string[];
  seed: number;
}

/** The grid size a mode really uses for the size the player asked for. */
export function sizeFor(mode: Mode, size: number): number {
  if (mode === "redblack") return REDBLACK_SIZE;
  const max = mode === "letters" ? MAX_LETTERS_SIZE : MAX_SIZE;
  return Math.min(max, Math.max(MIN_SIZE, Math.round(size)));
}

/** A small seeded random number generator (mulberry32), so a board can be dealt again. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

/** Fisher–Yates shuffle into a new array. */
export function shuffle<T>(items: readonly T[], next: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function numbers(count: number, ink: Ink): Cell[] {
  const prefix = ink === "red" ? "r" : "k";
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i + 1}`,
    label: String(i + 1),
    ink,
  }));
}

/** The cells a board holds and the order to find them in, before shuffling. */
function deck(mode: Mode, size: number): { cells: Cell[]; order: string[] } {
  const count = size * size;
  switch (mode) {
    case "classic":
    case "reshuffle": {
      const cells = numbers(count, "plain");
      return { cells, order: cells.map((c) => c.id) };
    }
    case "reverse": {
      const cells = numbers(count, "plain");
      return { cells, order: cells.map((c) => c.id).reverse() };
    }
    case "letters": {
      const cells = Array.from({ length: count }, (_, i) => ({
        id: `l${LETTERS[i]}`,
        label: LETTERS[i],
        ink: "plain" as const,
      }));
      return { cells, order: cells.map((c) => c.id) };
    }
    case "redblack": {
      const black = numbers(Math.ceil(count / 2), "plain");
      const red = numbers(Math.floor(count / 2), "red");
      const order: string[] = [];
      for (let i = 0; i < black.length; i++) {
        order.push(black[i].id);
        const r = red[red.length - 1 - i];
        if (r) order.push(r.id);
      }
      return { cells: [...black, ...red], order };
    }
  }
}

export function makeBoard(mode: Mode, size: number, seed: number = newSeed()): Board {
  const n = sizeFor(mode, size);
  const { cells, order } = deck(mode, n);
  return { mode, size: n, cells: shuffle(cells, random(seed)), order, seed };
}

/** One correct find: when, in ms from the start, and where on the grid it was. */
export interface Hit {
  at: number;
  index: number;
}

export interface Run {
  board: Board;
  /** How many cells have been found. */
  step: number;
  hits: Hit[];
  errors: number;
  /** Random numbers for reshuffles; seeded from the board, so a run can be replayed. */
  next: () => number;
}

export function startRun(board: Board): Run {
  return { board, step: 0, hits: [], errors: 0, next: random(board.seed ^ 0x9e3779b9) };
}

export type PressResult = "hit" | "miss" | "done";

/** The id of the cell the player looks for now, or null once every cell is found. */
export function target(run: Run): string | null {
  return run.board.order[run.step] ?? null;
}

/** What the player is looking for, as they read it, for example "24" in red. */
export function targetCell(run: Run): Cell | null {
  const id = target(run);
  return id ? (run.board.cells.find((c) => c.id === id) ?? null) : null;
}

/**
 * The player pressed the cell at `index`, `at` ms after the start. Returns the new run
 * and what happened. Presses after the end change nothing.
 */
export function press(run: Run, index: number, at: number): { run: Run; result: PressResult } {
  const want = target(run);
  const cell = run.board.cells[index];
  if (want === null) return { run, result: "done" };
  if (!cell || cell.id !== want) return { run: { ...run, errors: run.errors + 1 }, result: "miss" };
  const step = run.step + 1;
  const hits = [...run.hits, { at, index }];
  const done = step >= run.board.order.length;
  let board = run.board;
  if (board.mode === "reshuffle" && !done) {
    board = { ...board, cells: shuffle(board.cells, run.next) };
  }
  return { run: { ...run, board, step, hits }, result: done ? "done" : "hit" };
}

export function isDone(run: Run): boolean {
  return run.step >= run.board.order.length;
}

/** Time spent on each find: the first from the start, the rest from the find before. */
export function splits(hits: readonly Hit[]): number[] {
  return hits.map((h, i) => Math.max(0, h.at - (i === 0 ? 0 : hits[i - 1].at)));
}

/**
 * Average time spent on finds at each grid position, in reading order; null where
 * nothing was found. Shows the parts of the grid the eye reaches last.
 */
export function zoneTimes(hits: readonly Hit[], size: number): (number | null)[] {
  const sum = Array.from({ length: size * size }, () => 0);
  const count = Array.from({ length: size * size }, () => 0);
  const each = splits(hits);
  for (let i = 0; i < hits.length; i++) {
    const at = hits[i].index;
    if (at < 0 || at >= sum.length) continue;
    sum[at] += each[i];
    count[at] += 1;
  }
  return sum.map((s, i) => (count[i] ? s / count[i] : null));
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Seconds with one decimal, for example "32.4 s". */
export function formatTime(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
}
