import type { Mode } from "./engine";
import type { Level } from "./store";

export const MODE_INFO: Record<Mode, { title: string; hint: string }> = {
  classic: { title: "Classic", hint: "Numbers from 1 up." },
  reverse: { title: "Reverse", hint: "Numbers from the highest down to 1." },
  letters: { title: "Letters", hint: "Letters from A on. Grids up to 5 × 5." },
  redblack: {
    title: "Red and black",
    hint: "Gorbov's 7 × 7 table: black from 1 up and red from 24 down, in turn. Trains switching between two tasks.",
  },
  reshuffle: { title: "Reshuffle", hint: "Numbers from 1 up. The grid shuffles after every find." },
};

export const LEVEL_INFO: Record<Level, { title: string; hint: string }> = {
  standard: {
    title: "Standard",
    hint: "The classic way: nothing is marked, so you keep count yourself.",
  },
  easy: {
    title: "Easy",
    hint: "Shows what to find next and dims what is found. Times are kept apart from standard ones.",
  },
};

/** "Classic 5 × 5", or "Classic 5 × 5, easy", for a heading or a chip. */
export function tableName(mode: Mode, size: number, level: Level = "standard"): string {
  const name = `${MODE_INFO[mode].title} ${size} × ${size}`;
  return level === "easy" ? `${name}, easy` : name;
}
