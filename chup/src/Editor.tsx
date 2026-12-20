import type { Highlighted } from "@snap/highlight";
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * A plain textarea laid over the same code drawn in colour. The colours come from the theme
 * the picture uses, so the editor looks like the picture while you type. The line numbers on
 * the left are buttons that mark lines for the picture. Long lines wrap to the width of the
 * pane, so the code always fits the column; each line number takes the height of its line.
 */
export function Editor({
  code,
  colors,
  marks,
  onChange,
  onMarks,
}: {
  code: string;
  colors: Highlighted | null;
  marks: number[];
  onChange: (code: string) => void;
  onMarks: (marks: number[]) => void;
}) {
  const lastMark = useRef<number | null>(null);
  const lines = useMemo(() => code.split("\n"), [code]);
  const marked = useMemo(() => new Set(marks), [marks]);

  // Colours lag the text by a frame while typing; until they catch up, draw the plain text so
  // the two layers never drift apart.
  const coloured =
    colors &&
    colors.lines.length >= lines.length &&
    lines.every((line, i) => colors.lines[i].map((t) => t.content).join("") === line)
      ? colors.lines
      : null;

  // A wrapped line is taller than one row, so each line number takes its line's height.
  const pre = useRef<HTMLPreElement>(null);
  const [rows, setRows] = useState<number[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the lines and colours change what the rows hold.
  useLayoutEffect(() => {
    const el = pre.current;
    if (!el) return;
    const measure = () => {
      const next = Array.from(el.children, (c) => (c as HTMLElement).offsetHeight);
      setRows((old) =>
        old.length === next.length && old.every((h, i) => h === next[i]) ? old : next,
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [lines, coloured]);

  // The line numbers are one stop for Tab; the arrow keys move between them.
  const [cursor, setCursor] = useState(1);
  const stop = Math.min(cursor, lines.length);
  const gutter = useRef<HTMLDivElement>(null);
  const onGutterKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowDown: stop + 1,
      ArrowUp: stop - 1,
      Home: 1,
      End: lines.length,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = Math.max(1, Math.min(lines.length, moves[e.key]));
    setCursor(next);
    gutter.current?.querySelectorAll("button")[next - 1]?.focus();
  };

  const toggle = (n: number, e: MouseEvent) => {
    setCursor(n);
    if (lastMark.current !== null && lastMark.current > lines.length) lastMark.current = null;
    const next = new Set(marked);
    if (e.shiftKey && lastMark.current !== null) {
      const [a, b] = [Math.min(lastMark.current, n), Math.max(lastMark.current, n)];
      const on = !marked.has(n);
      for (let i = a; i <= b; i++) {
        if (on) next.add(i);
        else next.delete(i);
      }
    } else if (next.has(n)) next.delete(n);
    else next.add(n);
    lastMark.current = n;
    onMarks([...next].sort((x, y) => x - y));
  };

  // Tab indents by two spaces. Escape first lets Tab leave the editor as usual.
  const escaped = useRef(false);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      escaped.current = true;
      return;
    }
    if (e.key !== "Tab" || escaped.current || e.shiftKey) {
      escaped.current = false;
      return;
    }
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = el;
    const next = `${code.slice(0, start)}  ${code.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + 2;
    });
  };

  const style = (
    colors ? { background: colors.bg, color: colors.fg, "--ed-bg": colors.bg } : {}
  ) as CSSProperties;

  return (
    <div className={`code-editor${colors?.light ? " is-light" : ""}`} style={style}>
      <div className="code-scroll">
        <div className="code-grid">
          {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the line buttons inside. */}
          <div className="code-gutter" ref={gutter} onKeyDown={onGutterKey}>
            {lines.map((_, i) => {
              const n = i + 1;
              return (
                <button
                  key={n}
                  type="button"
                  className={marked.has(n) ? "gutter-num on" : "gutter-num"}
                  aria-pressed={marked.has(n)}
                  aria-label={`Mark line ${n}`}
                  tabIndex={n === stop ? 0 : -1}
                  style={rows[i] ? { height: rows[i] } : undefined}
                  onClick={(e) => toggle(n, e)}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <div className="code-text">
            <pre aria-hidden="true" ref={pre}>
              {lines.map((line, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines have no other identity.
                  key={i}
                  className={marked.has(i + 1) ? "code-line on" : "code-line"}
                >
                  {coloured
                    ? coloured[i].map((t, k) => (
                        <span
                          // biome-ignore lint/suspicious/noArrayIndexKey: tokens have no other identity.
                          key={k}
                          style={{
                            color: t.color,
                            fontStyle: (t.fontStyle ?? 0) & 1 ? "italic" : undefined,
                            fontWeight: (t.fontStyle ?? 0) & 2 ? 700 : undefined,
                          }}
                        >
                          {t.content}
                        </span>
                      ))
                    : line}
                  {"\n"}
                </span>
              ))}
            </pre>
            <textarea
              aria-label="Code"
              value={code}
              wrap="soft"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
