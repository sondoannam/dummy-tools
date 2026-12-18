import type { Board as BoardData } from "./engine";

/**
 * The grid the player searches. Cells answer on pointer down, not on click, so the
 * time is taken when the finger or the button goes down. Enter and Space work too.
 */
export function Board({
  board,
  found,
  markFound,
  fixation,
  miss,
  onPress,
}: {
  board: BoardData;
  /** Ids of the cells found so far. */
  found: ReadonlySet<string>;
  markFound: boolean;
  fixation: boolean;
  /** The index of a cell to flash as a mistake, if any. */
  miss: number | null;
  onPress: (index: number) => void;
}) {
  const { size, cells } = board;
  return (
    <div
      className="relative grid w-full gap-1.5 select-none"
      style={{
        gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
        aspectRatio: "1",
        containerType: "inline-size",
      }}
    >
      {cells.map((cell, index) => {
        const done = markFound && found.has(cell.id);
        const missed = miss === index;
        return (
          <button
            key={cell.id}
            type="button"
            aria-label={cell.ink === "red" ? `Red ${cell.label}` : cell.label}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              onPress(index);
            }}
            onClick={(e) => {
              // A pointer press was handled on pointer down; detail 0 means a key press.
              if (e.detail === 0) onPress(index);
            }}
            className={`grid place-items-center rounded-md border font-semibold tabular-nums transition-[background-color,opacity] duration-150 outline-none focus-visible:outline-2 focus-visible:outline-focus ${
              missed ? "border-hot bg-hot/20" : "border-line bg-raised hover:bg-hover"
            } ${cell.ink === "red" ? "text-hot" : "text-ink"} ${done ? "opacity-30" : ""}`}
            style={{ fontSize: `${Math.round(40 / size)}cqw` }}
          >
            {cell.label}
          </button>
        );
      })}
      {fixation ? (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-focus opacity-80"
        />
      ) : null}
    </div>
  );
}
