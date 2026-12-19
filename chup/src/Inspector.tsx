import { BACKGROUNDS, type Background, backgroundById, thumbnail } from "@snap/backgrounds";
import { highlight, THEMES, type ThemeId } from "@snap/highlight";
import type { Frame } from "@snap/render";
import { type ReactNode, useEffect, useState } from "react";
import { PRESETS } from "./presets";
import { type Shot, SIZES } from "./share";

const FRAMES: { id: Frame; title: string }[] = [
  { id: "mac", title: "macOS" },
  { id: "windows", title: "Windows" },
  { id: "none", title: "None" },
];

interface Swatch {
  bg: string;
  inks: string[];
}

/** A few colours from each theme, read by colouring one short line of code with it. */
function useThemeSwatches(): Partial<Record<ThemeId, Swatch>> {
  const [swatches, setSwatches] = useState<Partial<Record<ThemeId, Swatch>>>({});
  useEffect(() => {
    let live = true;
    for (const t of THEMES) {
      highlight('export const a = fn("b", 1)', "typescript", t.id)
        .then((h) => {
          const inks = [
            ...new Set(
              h.lines[0]
                .filter((k) => k.content.trim() && k.color)
                .map((k) => (k.color as string).slice(0, 7).toLowerCase()),
            ),
          ].slice(0, 4);
          if (live) setSwatches((s) => ({ ...s, [t.id]: { bg: h.bg, inks } }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, []);
  return swatches;
}

const BG_GROUPS: { title: string; kinds: Background["kind"][] }[] = [
  { title: "Scenes", kinds: ["scene"] },
  { title: "Gradients", kinds: ["gradient"] },
  { title: "Patterns", kinds: ["pattern"] },
  { title: "Plain", kinds: ["solid", "none"] },
];

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="ins-section">
      <h2>
        {title}
        {note ? <span className="ins-current">{note}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Segment<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: { id: T; title: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="segment">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.id} className="seg-opt">
          <input
            className="pick"
            type="radio"
            name={name}
            checked={value === o.id}
            onChange={() => onChange(o.id)}
          />
          <span className="seg-face">{o.title}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Slider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="slider">
      <label className="slider-label" htmlFor={id}>
        {label}
      </label>
      <output className="slider-value" htmlFor={id}>
        {value}
        {unit}
      </output>
      <input
        id={id}
        className="slider-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="toggle">
      <span>{children}</span>
      <input
        className="toggle-input"
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export type Scale = 1 | 2 | 4;

export function Inspector({
  shot,
  set,
  scale,
  setScale,
  outSize,
  onSavePng,
  onSaveSvg,
  onCopyLink,
}: {
  shot: Shot;
  set: (patch: Partial<Shot>) => void;
  scale: Scale;
  setScale: (s: Scale) => void;
  outSize: { width: number; height: number } | null;
  onSavePng: () => void;
  onSaveSvg: () => void;
  onCopyLink: () => void;
}) {
  const swatches = useThemeSwatches();
  return (
    <aside className="inspector" aria-label="Picture settings">
      <Section title="Looks">
        <fieldset className="presets">
          <legend className="sr-only">Looks</legend>
          {PRESETS.map((p) => {
            const sw = swatches[p.theme];
            const on =
              shot.theme === p.theme && shot.background === p.background && shot.frame === p.frame;
            return (
              <label key={p.id} className="preset" title={p.title}>
                <input
                  className="pick"
                  type="radio"
                  name="preset"
                  checked={on}
                  onChange={() => {
                    const padding = shot.background === "none" ? 64 : shot.padding;
                    set({ theme: p.theme, background: p.background, frame: p.frame, padding });
                  }}
                />
                <span
                  className="preset-face"
                  style={{ backgroundImage: `url("${thumbnail(p.background)}")` }}
                >
                  <span className="preset-window" style={{ background: sw?.bg ?? "#1e1e2e" }}>
                    {(sw?.inks ?? []).slice(0, 3).map((c, i) => (
                      <i key={c} style={{ background: c, width: `${[70, 45, 58][i]}%` }} />
                    ))}
                  </span>
                </span>
                <span className="preset-name">{p.title}</span>
              </label>
            );
          })}
        </fieldset>
      </Section>

      <Section title="Theme">
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => {
            const sw = swatches[t.id];
            return (
              <label key={t.id} className="theme-chip">
                <input
                  className="pick"
                  type="radio"
                  name="theme"
                  checked={shot.theme === t.id}
                  onChange={() => set({ theme: t.id })}
                />
                <span className="theme-face" style={sw ? { background: sw.bg } : undefined}>
                  {(sw?.inks ?? []).map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>
                <span className="theme-name">{t.title}</span>
              </label>
            );
          })}
        </div>
      </Section>

      <Section title="Background" note={backgroundById(shot.background).title}>
        {BG_GROUPS.map((g) => (
          <fieldset key={g.title} className="swatches">
            <legend className="swatch-group">{g.title}</legend>
            {BACKGROUNDS.filter((b) => g.kinds.includes(b.kind)).map((b) => (
              <label key={b.id} title={b.title} className={b.kind === "none" ? "checker" : ""}>
                <input
                  className="pick"
                  type="radio"
                  name="background"
                  checked={shot.background === b.id}
                  onChange={() => {
                    // Transparent drops the space around the window; leaving it brings the space back.
                    const wasNone = shot.background === "none";
                    const padding = b.kind === "none" ? 0 : wasNone ? 64 : shot.padding;
                    set({ background: b.id, padding });
                  }}
                />
                <img src={thumbnail(b.id)} alt={b.title} width={48} height={32} loading="lazy" />
              </label>
            ))}
          </fieldset>
        ))}
      </Section>

      <Section title="Window">
        <Segment
          name="frame"
          label="Window"
          value={shot.frame}
          options={FRAMES}
          onChange={(frame) => set({ frame })}
        />
        <div className="field">
          <label className="field-label" htmlFor="title">
            Title
          </label>
          <input
            id="title"
            className="field-input"
            value={shot.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="app.ts"
            disabled={shot.frame === "none"}
          />
        </div>
        <Toggle checked={shot.lineNumbers} onChange={(lineNumbers) => set({ lineNumbers })}>
          Line numbers
        </Toggle>
        <Toggle checked={shot.shadow} onChange={(shadow) => set({ shadow })}>
          Shadow
        </Toggle>
      </Section>

      <Section title="Marked lines">
        <Segment
          name="markStyle"
          label="How marked lines show"
          value={shot.markStyle}
          options={[
            { id: "highlight", title: "Highlight" },
            { id: "focus", title: "Focus" },
          ]}
          onChange={(markStyle) => set({ markStyle })}
        />
        <p className="ins-note">
          {shot.marks.length > 0 ? (
            <>
              {shot.marks.length === 1 ? "1 line marked." : `${shot.marks.length} lines marked.`}{" "}
              <button type="button" className="text-button" onClick={() => set({ marks: [] })}>
                Clear
              </button>
            </>
          ) : (
            "Click a line number in the code to mark it. Shift-click marks a range."
          )}
        </p>
      </Section>

      <Section title="Layout">
        <div className="field">
          <label className="field-label" htmlFor="size">
            Size
          </label>
          <select
            id="size"
            className="field-input"
            value={shot.size}
            onChange={(e) => set({ size: e.target.value })}
          >
            {SIZES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.size ? `${s.title}, ${s.size.w} × ${s.size.h}` : s.title}
              </option>
            ))}
          </select>
        </div>
        {shot.size === "auto" ? (
          <Slider
            id="width"
            label="Width"
            value={shot.width}
            min={400}
            max={1600}
            step={20}
            unit="px"
            onChange={(width) => set({ width })}
          />
        ) : null}
        <Slider
          id="padding"
          label="Padding"
          value={shot.padding}
          min={0}
          max={160}
          step={4}
          unit="px"
          onChange={(padding) => set({ padding })}
        />
        <Slider
          id="font"
          label="Text size"
          value={shot.fontSize}
          min={11}
          max={28}
          unit="px"
          onChange={(fontSize) => set({ fontSize })}
        />
      </Section>

      <Section title="Export">
        <div className="export-row">
          <Segment<"1" | "2" | "4">
            name="scale"
            label="Scale"
            value={String(scale) as "1" | "2" | "4"}
            options={[
              { id: "1", title: "1x" },
              { id: "2", title: "2x" },
              { id: "4", title: "4x" },
            ]}
            onChange={(v) => setScale(Number(v) as Scale)}
          />
          {outSize ? (
            <span className="ins-note">
              {outSize.width * scale} × {outSize.height * scale} px
            </span>
          ) : null}
        </div>
        <div className="export-buttons">
          <button type="button" className="ghost" onClick={onSavePng}>
            Save PNG
          </button>
          <button type="button" className="ghost" onClick={onSaveSvg}>
            Save SVG
          </button>
          <button type="button" className="ghost" onClick={onCopyLink}>
            Copy link
          </button>
        </div>
        <Toggle checked={shot.credit} onChange={(credit) => set({ credit })}>
          <span className="quiet">Chụp mark in the corner</span>
        </Toggle>
      </Section>
    </aside>
  );
}
