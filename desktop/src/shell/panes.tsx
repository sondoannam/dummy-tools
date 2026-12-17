import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

/**
 * Panels you can drag wider or narrower and fold away. Each one remembers its size and
 * whether it is folded, per window, under its own key.
 */

interface PaneState {
  size: number;
  collapsed: boolean;
}

export interface Pane extends PaneState {
  setSize: (n: number) => void;
  setCollapsed: (c: boolean) => void;
  toggle: () => void;
  min: number;
  max: number;
  initial: number;
}

export function usePane(key: string, initial: number, min: number, max: number): Pane {
  const storageKey = `dummie.pane.${key}`;
  const [state, setState] = useState<PaneState>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as PaneState | null;
      if (saved && typeof saved.size === "number") {
        return { size: clamp(saved.size, min, max), collapsed: !!saved.collapsed };
      }
    } catch {
      /* start fresh */
    }
    return { size: initial, collapsed: false };
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      /* storage full or off */
    }
  }, [storageKey, state]);

  const setSize = useCallback(
    (n: number) => setState((s) => ({ ...s, size: clamp(Math.round(n), min, max) })),
    [min, max],
  );
  const setCollapsed = useCallback((c: boolean) => setState((s) => ({ ...s, collapsed: c })), []);
  const toggle = useCallback(() => setState((s) => ({ ...s, collapsed: !s.collapsed })), []);
  return { ...state, setSize, setCollapsed, toggle, min, max, initial };
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/**
 * The bar between two panels. Drag it, use the arrow keys, or double-click to go back to
 * the first size. `edge` says which side of the bar the pane sits on.
 */
export function ResizeHandle({
  pane,
  label,
  axis = "x",
  edge = "before",
  className = "",
}: {
  pane: Pane;
  label: string;
  axis?: "x" | "y";
  edge?: "before" | "after";
  className?: string;
}) {
  const start = useRef<{ at: number; size: number } | null>(null);
  const sign = edge === "before" ? 1 : -1;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { at: axis === "x" ? e.clientX : e.clientY, size: pane.size };
    document.body.style.cursor = axis === "x" ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";
    // Panes ease to a new width, except while someone drags them.
    document.body.dataset.resizing = "";
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const at = axis === "x" ? e.clientX : e.clientY;
    pane.setSize(start.current.size + sign * (at - start.current.at));
  };
  const end = () => {
    start.current = null;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    delete document.body.dataset.resizing;
  };

  const step = (e: React.KeyboardEvent) => {
    const keys = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    const i = keys.indexOf(e.key);
    if (i === -1) return;
    e.preventDefault();
    pane.setSize(pane.size + (i === 0 ? -1 : 1) * sign * (e.shiftKey ? 40 : 10));
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter; <hr> cannot take focus or be dragged
    <div
      role="separator"
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuenow={pane.size}
      aria-valuemin={pane.min}
      aria-valuemax={pane.max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={step}
      onDoubleClick={() => pane.setSize(pane.initial)}
      className={`group relative z-10 shrink-0 outline-none ${axis === "x" ? "w-0 cursor-col-resize" : "h-0 cursor-row-resize"} ${className}`}
    >
      <span
        aria-hidden
        className={`absolute ${axis === "x" ? "inset-y-0 -left-[3px] w-[6px]" : "inset-x-0 -top-[3px] h-[6px]"} transition-colors group-hover:bg-focus/40 group-focus-visible:bg-focus/60 group-active:bg-focus/60`}
      />
    </div>
  );
}
