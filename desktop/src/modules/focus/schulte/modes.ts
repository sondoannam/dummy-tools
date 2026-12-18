import type { Mode } from "./engine";

export const MODE_INFO: Record<Mode, { title: string; hint: string }> = {
  classic: { title: "Classic", hint: "Numbers from 1 up." },
  reverse: { title: "Reverse", hint: "Numbers from the highest down to 1." },
  letters: { title: "Letters", hint: "Letters from A on. Grids up to 5 × 5." },
  redblack: {
    title: "Red and black",
    hint:
      "Gorbov's 7 × 7 table: black from 1 up and red from 24 down, in turn. Trains switching between two tasks.",
  },
  reshuffle: { title: "Reshuffle", hint: "Numbers from 1 up. The grid shuffles after every find." },
};

/** "Classic 5 × 5", for a heading or a chip. */
export function tableName(mode: Mode, size: number): string {
  return `${MODE_INFO[mode].title} ${size} × ${size}`;
}
