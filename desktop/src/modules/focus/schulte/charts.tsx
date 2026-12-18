import { formatTime } from "./engine";

/**
 * Small charts drawn as SVG with the theme's colours, so they follow every theme and
 * need no chart library.
 */

export interface Bar {
  id: string;
  label: string;
  ms: number;
}

/** Time spent on each find, in the order found. The slowest three stand out. */
export function SplitBars({ bars }: { bars: Bar[] }) {
  if (bars.length === 0) return null;
  const max = Math.max(...bars.map((b) => b.ms), 1);
  const slow = new Set(
    [...bars]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 3)
      .map((b) => b.id),
  );
  const width = 600;
  const height = 120;
  const gap = 2;
  const w = (width - gap * (bars.length - 1)) / bars.length;
  const slowest = bars.filter((b) => slow.has(b.id)).sort((a, b) => b.ms - a.ms);
  const summary = `Slowest finds: ${slowest.map((b) => `${b.label} (${formatTime(b.ms)})`).join(", ")}`;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${width} ${height + 18}`} className="block h-auto w-full">
        <title>{summary}</title>
        {bars.map((b, i) => {
          const h = Math.max(2, (b.ms / max) * height);
          const x = i * (w + gap);
          const hot = slow.has(b.id);
          return (
            <g key={b.id}>
              <rect
                x={x}
                y={height - h}
                width={w}
                height={h}
                rx={Math.min(2, w / 4)}
                fill={hot ? "var(--seg-warn)" : "var(--seg-on)"}
                opacity={hot ? 1 : 0.55}
              >
                <title>{`${b.label}: ${formatTime(b.ms)}`}</title>
              </rect>
              {bars.length <= 25 || hot ? (
                <text
                  x={x + w / 2}
                  y={height + 13}
                  textAnchor="middle"
                  fontSize={10}
                  fill={hot ? "var(--ink)" : "var(--ink-3)"}
                >
                  {b.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-[13px] text-ink-2">{summary}</figcaption>
    </figure>
  );
}

/** The grid again, shaded by how long finds took at each place. */
export function ZoneMap({ zones, size }: { zones: (number | null)[]; size: number }) {
  const known = zones.filter((z): z is number => z !== null);
  if (known.length === 0) return null;
  const low = Math.min(...known);
  const high = Math.max(...known);
  return (
    <div
      aria-hidden
      className="grid gap-0.5 overflow-hidden rounded-md border border-line"
      style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, width: size * 30 }}
    >
      {zones.map((z, i) => {
        const share = z === null || high === low ? 0 : (z - low) / (high - low);
        // biome-ignore lint/suspicious/noArrayIndexKey: one square per grid place, which never move
        return (
          <span
            key={i}
            className="aspect-square"
            title={z === null ? undefined : formatTime(z)}
            style={{
              background: `color-mix(in srgb, var(--seg-warn) ${Math.round(8 + share * 72)}%, var(--raised))`,
            }}
          />
        );
      })}
    </div>
  );
}

/** Times of the last tables of one kind, oldest on the left, with the best marked. */
export function Trend({ times, best }: { times: number[]; best: number | null }) {
  if (times.length === 0) return null;
  const width = 600;
  const height = 160;
  const pad = { top: 12, right: 12, bottom: 20, left: 48 };
  const max = Math.max(...times);
  const min = Math.min(...times, best ?? Number.POSITIVE_INFINITY);
  const span = Math.max(max - min, 1000);
  const top = max + span * 0.1;
  const bottom = Math.max(0, min - span * 0.1);
  const y = (ms: number) =>
    pad.top + ((top - ms) / (top - bottom)) * (height - pad.top - pad.bottom);
  const step = times.length > 1 ? (width - pad.left - pad.right) / (times.length - 1) : 0;
  const x = (i: number) => pad.left + (times.length > 1 ? i * step : (width - pad.left) / 2);
  const points = times.map((t, i) => `${x(i)},${y(t)}`).join(" ");
  const label = `Your last ${times.length} times, from ${formatTime(times[0])} to ${formatTime(times[times.length - 1])}`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full">
      <title>{label}</title>
      <line
        x1={pad.left}
        x2={width - pad.right}
        y1={height - pad.bottom}
        y2={height - pad.bottom}
        stroke="var(--line)"
      />
      <text x={pad.left - 6} y={y(top) + 4} textAnchor="end" fontSize={11} fill="var(--ink-3)">
        {formatTime(top)}
      </text>
      <text x={pad.left - 6} y={y(bottom)} textAnchor="end" fontSize={11} fill="var(--ink-3)">
        {formatTime(bottom)}
      </text>
      {best !== null ? (
        <g>
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={y(best)}
            y2={y(best)}
            stroke="var(--good)"
            strokeDasharray="4 4"
          />
          <text
            x={width - pad.right}
            y={y(best) - 4}
            textAnchor="end"
            fontSize={11}
            fill="var(--good)"
          >
            {`best ${formatTime(best)}`}
          </text>
        </g>
      ) : null}
      <polyline points={points} fill="none" stroke="var(--ink-2)" strokeWidth={1.5} />
      {times.map((t, i) => {
        // biome-ignore lint/suspicious/noArrayIndexKey: one dot per result, in a fixed order
        return (
          <circle key={i} cx={x(i)} cy={y(t)} r={3} fill="var(--ink)">
            <title>{formatTime(t)}</title>
          </circle>
        );
      })}
    </svg>
  );
}
