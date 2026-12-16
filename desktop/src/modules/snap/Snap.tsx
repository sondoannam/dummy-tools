import { Check, ClipboardPaste, Copy, Download, FileCode2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inTauri } from "@/lib/rpc";
import { useUi } from "@/shell/store";
import { Button, PageHeader } from "@/shell/ui";
import { BACKGROUNDS, thumbnail } from "./backgrounds";
import { copyPng, download, embeddedFontCss, monoMeasurer, toPng } from "./export";
import {
  type CodeLang,
  detectLang,
  highlight,
  LANGS,
  type LangId,
  THEMES,
  type ThemeId,
} from "./highlight";
import { type Frame, type Rendered, renderSnap } from "./render";
import { matchingPreset, PRESETS, type Preset, useSnap } from "./store";

/** What the browser preview "finds" on the clipboard when it may not read the real one. */
export const SAMPLE = `import { readFile } from "node:fs/promises";

export async function loadConfig(path: string): Promise<Config> {
  const raw = await readFile(path, "utf8");
  const config = JSON.parse(raw) as Partial<Config>;
  // Fill in what the file leaves out.
  return { retries: 3, timeoutMs: 10_000, ...config };
}
`;

const FRAMES: { id: Frame; title: string }[] = [
  { id: "mac", title: "macOS" },
  { id: "windows", title: "Windows" },
  { id: "none", title: "None" },
];

const field = "block font-semibold mb-1.5";
const select =
  "h-8 w-full rounded-md border border-line-strong bg-pane px-2 outline-none focus:outline-2 focus:outline-focus";

export function Snap() {
  const { look, saved, setLook, applyPreset, savePreset, removePreset, takeHandoff } = useSnap();
  const toast = useUi((s) => s.toast);
  const [code, setCode] = useState("");
  const [lang, setLang] = useState<LangId>("auto");
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [clipboardReady, setClipboardReady] = useState(!inTauri());
  const [copied, setCopied] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);

  const detected = useMemo(() => detectLang(code), [code]);
  const codeLang: CodeLang = lang === "auto" ? detected : lang;
  const current = matchingPreset(look, [...PRESETS, ...saved]);

  // A tree or a snippet handed over from another screen.
  useEffect(() => {
    const h = takeHandoff();
    if (h) {
      setCode(h.code);
      setLang(h.lang);
      setLook({ title: h.title });
    }
  }, [takeHandoff, setLook]);

  // The button lights up when there may be something new to paste. The app will ask the
  // system whether the clipboard holds text without reading it; the preview assumes it does
  // whenever you come back to the window or copy something.
  useEffect(() => {
    const lit = () => setClipboardReady(true);
    window.addEventListener("focus", lit);
    document.addEventListener("copy", lit);
    return () => {
      window.removeEventListener("focus", lit);
      document.removeEventListener("copy", lit);
    };
  }, []);

  const take = useCallback((text: string) => {
    setCode(text.replace(/\r\n/g, "\n"));
    setLang("auto");
    setClipboardReady(false);
  }, []);

  // ⌘V anywhere on the screen pastes into the editor when it is empty or not focused.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      const text = e.clipboardData?.getData("text/plain");
      if (text) {
        e.preventDefault();
        take(text);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [take]);

  const pasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        take(text);
        return;
      }
    } catch {
      /* not allowed here */
    }
    if (inTauri()) {
      toast("The clipboard has no text to paste");
      return;
    }
    take(SAMPLE);
    toast("The preview pasted a sample. The app pastes what you copied.");
  };

  const draw = useCallback(
    async (withFont: boolean, uid: string) => {
      const hl = await highlight(code || " ", codeLang, look.theme);
      const measure = await monoMeasurer(look.fontSize);
      const fontCss = withFont ? await embeddedFontCss() : undefined;
      return renderSnap(hl, look, measure, { uid, fontCss });
    },
    [code, codeLang, look],
  );

  useEffect(() => {
    if (!code) {
      setRendered(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      draw(false, "snap-preview")
        .then((r) => live && setRendered(r))
        .catch(() => undefined);
    }, 90);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [code, draw]);

  const fileName = (ext: string) =>
    `${(look.title || "snap").replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "snap"}.${ext}`;

  const pngOf = async () => {
    const r = await draw(true, "snap");
    return toPng(r.svg, r.width, r.height, 2);
  };

  const copyImage = async () => {
    if (await copyPng(pngOf())) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } else {
      toast("This window cannot put images on the clipboard. Save the PNG instead.");
    }
  };

  const savePng = async () => download(await pngOf(), fileName("png"));
  const saveSvg = async () => {
    const r = await draw(true, "snap");
    download(new Blob([r.svg], { type: "image/svg+xml" }), fileName("svg"));
  };

  const segment = (on: boolean) =>
    `h-8 flex-1 px-2 ${on ? "bg-ink text-pane font-semibold" : "text-ink-2 hover:bg-hover"}`;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Snap"
        detail="Turn code into a picture for a chat, a post or a slide."
        actions={
          <>
            <Button disabled={!code} onClick={saveSvg}>
              <FileCode2 size={15} aria-hidden />
              SVG
            </Button>
            <Button disabled={!code} onClick={savePng}>
              <Download size={15} aria-hidden />
              PNG
            </Button>
            <Button variant="primary" disabled={!code} onClick={copyImage}>
              {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
              {copied ? "Copied" : "Copy image"}
            </Button>
          </>
        }
      />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,300px)_minmax(0,1fr)] max-[860px]:grid-cols-[minmax(0,1fr)]">
        <form
          aria-label="Look"
          className="space-y-5 overflow-y-auto border-r border-line px-5 py-5 scrollbar-thin"
          onSubmit={(e) => e.preventDefault()}
        >
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className={field}>Presets</legend>
            <div className="grid grid-cols-2 gap-2">
              {[...PRESETS, ...saved].map((p) => (
                <PresetButton
                  key={p.id}
                  preset={p}
                  on={current?.id === p.id}
                  onPick={() => applyPreset(p)}
                  onRemove={p.id.startsWith("mine-") ? () => removePreset(p.id) : undefined}
                />
              ))}
            </div>
            {naming === null ? (
              <button
                type="button"
                disabled={!!current}
                onClick={() => setNaming("")}
                className="mt-2 text-[13px] font-semibold text-ink-2 underline-offset-2 hover:underline disabled:text-ink-3 disabled:no-underline"
              >
                {current ? `Using ${current.title}` : "Save this look as a preset"}
              </button>
            ) : (
              <span className="mt-2 flex gap-1.5">
                <input
                  // biome-ignore lint/a11y/noAutofocus: the field opens because you asked to name it
                  autoFocus
                  value={naming}
                  onChange={(e) => setNaming(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setNaming(null);
                    if (e.key === "Enter" && naming.trim()) {
                      savePreset(naming.trim());
                      setNaming(null);
                    }
                  }}
                  placeholder="Name"
                  aria-label="Preset name"
                  className="h-8 w-full rounded-md border border-line-strong bg-pane px-2.5 outline-none focus:outline-2 focus:outline-focus"
                />
                <Button
                  disabled={!naming.trim()}
                  onClick={() => {
                    savePreset(naming.trim());
                    setNaming(null);
                  }}
                >
                  Save
                </Button>
              </span>
            )}
          </fieldset>

          <label className="block">
            <span className={field}>Syntax theme</span>
            <select
              value={look.theme}
              onChange={(e) => setLook({ theme: e.target.value as ThemeId })}
              className={select}
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={field}>Language</span>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as LangId)}
              className={select}
            >
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id === "auto"
                    ? `Detect (${LANGS.find((x) => x.id === detected)?.title ?? "Plain text"})`
                    : l.title}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="m-0 min-w-0 space-y-2.5 border-0 p-0">
            <legend className={field}>Window</legend>
            <div className="flex overflow-hidden rounded-md border border-line-strong">
              {FRAMES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={look.frame === f.id}
                  onClick={() => setLook({ frame: f.id })}
                  className={segment(look.frame === f.id)}
                >
                  {f.title}
                </button>
              ))}
            </div>
            <input
              value={look.title}
              onChange={(e) => setLook({ title: e.target.value })}
              disabled={look.frame === "none"}
              placeholder="Title, like config.ts"
              aria-label="Window title"
              className="h-8 w-full rounded-md border border-line-strong bg-pane px-2.5 font-mono text-[12.5px] outline-none placeholder:font-sans placeholder:text-ink-3 focus:outline-2 focus:outline-focus disabled:opacity-45"
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={look.lineNumbers}
                onChange={(e) => setLook({ lineNumbers: e.target.checked })}
              />
              Line numbers
            </label>
          </fieldset>

          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className={field}>Background</legend>
            <div className="grid grid-cols-4 gap-1.5">
              {BACKGROUNDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  title={b.title}
                  aria-label={b.title}
                  aria-pressed={look.background === b.id}
                  onClick={() => setLook({ background: b.id, padding: look.padding || 48 })}
                  className={`aspect-[8/5] overflow-hidden rounded-md border-2 ${look.background === b.id ? "border-ink" : "border-transparent hover:border-line-strong"} ${b.kind === "none" ? "checker" : ""}`}
                >
                  {b.kind === "none" ? null : (
                    <img src={thumbnail(b.id)} alt="" className="h-full w-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          </fieldset>

          <Slider
            label="Padding"
            value={look.padding}
            min={0}
            max={128}
            step={8}
            onChange={(padding) => setLook({ padding })}
          />
          <Slider
            label="Font size"
            value={look.fontSize}
            min={12}
            max={22}
            step={1}
            onChange={(fontSize) => setLook({ fontSize })}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={look.shadow}
              disabled={look.padding === 0}
              onChange={(e) => setLook({ shadow: e.target.checked })}
            />
            Shadow under the window
          </label>
        </form>

        <section
          aria-label="Code and preview"
          className="flex min-h-0 flex-col overflow-y-auto scrollbar-thin"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-2.5">
            <Button
              variant={clipboardReady ? "primary" : "plain"}
              onClick={pasteClipboard}
              aria-describedby="paste-hint"
            >
              <ClipboardPaste size={15} aria-hidden />
              Paste your clipboard
              {clipboardReady ? (
                <span className="ml-0.5 size-1.5 rounded-full bg-[var(--cable-4)]" aria-hidden />
              ) : null}
            </Button>
            <span id="paste-hint" className="text-ink-3">
              {clipboardReady
                ? "You have something copied."
                : "Or press ⌘V anywhere on this screen."}
            </span>
            {code ? (
              <Button
                variant="quiet"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  setCode("");
                  editor.current?.focus();
                }}
              >
                <Trash2 size={14} aria-hidden />
                Clear
              </Button>
            ) : null}
          </div>
          <textarea
            ref={editor}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            aria-label="Code"
            placeholder="Paste or type code here"
            rows={Math.min(14, Math.max(6, code.split("\n").length + 1))}
            className="block w-full resize-y border-b border-line bg-raised px-5 py-3 font-mono text-[13px] leading-[1.55] outline-none placeholder:font-sans placeholder:text-ink-3"
          />
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-6">
            {rendered ? (
              <>
                <div
                  role="img"
                  aria-label="Preview of the picture"
                  className="checker max-w-full overflow-hidden rounded-sm [&>svg]:block [&>svg]:h-auto [&>svg]:max-w-full"
                  // The SVG is built by renderSnap from escaped text, never from raw markup.
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
                  dangerouslySetInnerHTML={{ __html: rendered.svg }}
                />
                <p className="text-[12.5px] text-ink-3">
                  {rendered.width * 2} × {rendered.height * 2} px PNG
                </p>
              </>
            ) : (
              <p className="max-w-[34ch] text-center text-ink-3">
                Paste some code and the picture appears here. Change the look on the left.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function PresetButton({
  preset,
  on,
  onPick,
  onRemove,
}: {
  preset: Preset;
  on: boolean;
  onPick: () => void;
  onRemove?: () => void;
}) {
  const theme = THEMES.find((t) => t.id === preset.theme)?.title ?? preset.theme;
  return (
    <div className="group relative">
      <button
        type="button"
        aria-pressed={on}
        onClick={onPick}
        className={`flex w-full flex-col overflow-hidden rounded-md border-2 text-left ${on ? "border-ink" : "border-line hover:border-line-strong"}`}
      >
        <span
          className={`block aspect-[8/4] w-full ${preset.background === "none" ? "checker" : ""}`}
        >
          {preset.background === "none" ? null : (
            <img src={thumbnail(preset.background)} alt="" className="h-full w-full object-cover" />
          )}
        </span>
        <span className="block px-2 py-1">
          <span className="block truncate text-[13px] font-semibold">{preset.title}</span>
          <span className="block truncate text-[12px] text-ink-3">{theme}</span>
        </span>
      </button>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${preset.title}`}
          className="absolute top-1 right-1 hidden rounded bg-pane/90 px-1.5 text-[12px] text-ink-2 group-hover:block focus:block"
        >
          Remove
        </button>
      ) : null}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex justify-between font-semibold">
        {label}
        <span className="font-normal text-ink-3 tabular-nums">{value}px</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--ink)]"
      />
    </label>
  );
}
