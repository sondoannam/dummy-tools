import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  FileCode2,
  ImagePlus,
  Monitor,
  PanelLeftClose,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inTauri } from "@/lib/rpc";
import { ResizeHandle, usePane } from "@/shell/panes";
import { useUi } from "@/shell/store";
import { Button, PageHeader, useBusy } from "@/shell/ui";
import { BACKGROUNDS, thumbnail } from "./backgrounds";
import {
  clipboardText,
  copyPng,
  embeddedFontCss,
  monoMeasurer,
  savePicture,
  toPng,
} from "./export";
import {
  type CodeLang,
  detectLang,
  highlight,
  LANGS,
  type LangId,
  THEMES,
  type ThemeId,
} from "./highlight";
import { type Photo, photoFromFile, wallpaper } from "./photo";
import { type Frame, type Rendered, renderSnap } from "./render";
import { matchingPreset, PRESETS, type Preset, SIZES, useSnap } from "./store";
import { tidy } from "./text";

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
  const {
    look,
    saved,
    setLook,
    applyPreset,
    savePreset,
    removePreset,
    takeHandoff,
    photo,
    setPhoto,
    tidyPaste,
    setTidyPaste,
  } = useSnap();
  const [sample, setSample] = useState(false);
  const [dropping, setDropping] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const toast = useUi((s) => s.toast);
  const [code, setCode] = useState("");
  const [lang, setLang] = useState<LangId>("auto");
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [clipboardReady, setClipboardReady] = useState(!inTauri());
  const [copied, setCopied] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const panel = usePane("snap.look", 300, 248, 440);
  const editorPane = usePane("snap.editor", 200, 96, 640);
  const sizeId = look.size
    ? (SIZES.find((z) => z.size?.w === look.size?.w && z.size?.h === look.size?.h)?.id ?? "custom")
    : "auto";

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

  // The button lights up when there may be something new to paste: whenever you come back to
  // the window or copy something. Nothing is read until the button is pressed.
  useEffect(() => {
    const lit = () => setClipboardReady(true);
    window.addEventListener("focus", lit);
    document.addEventListener("copy", lit);
    return () => {
      window.removeEventListener("focus", lit);
      document.removeEventListener("copy", lit);
    };
  }, []);

  const take = useCallback(
    (text: string) => {
      setCode(tidyPaste ? tidy(text) : text.replace(/\r\n?/g, "\n"));
      setLang("auto");
      setClipboardReady(false);
      setSample(false);
    },
    [tidyPaste],
  );

  // ⌘V anywhere on the screen pastes into the editor when it is empty or not focused.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (editable(e.target)) return;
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
      const text = await clipboardText();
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
    setSample(true);
  };

  // Each photo import takes a ticket; choosing another background or another photo, or leaving
  // the screen, makes an import still on its way stale, so it cannot take the background back.
  const photoTicket = useRef(0);
  useEffect(() => {
    if (look.background !== "photo") photoTicket.current++;
  }, [look.background]);
  useEffect(
    () => () => {
      photoTicket.current++;
    },
    [],
  );

  const applyPhoto = async (get: () => Promise<Photo>) => {
    const ticket = ++photoTicket.current;
    try {
      const next = await get();
      if (ticket !== photoTicket.current) return;
      setPhoto(next);
      setLook({ background: "photo", padding: look.padding || 64 });
    } catch (error) {
      if (ticket !== photoTicket.current) return;
      toast(
        `Could not use that picture: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const drop = {
    onDragOver: (e: DragEvent) => {
      const types = [...e.dataTransfer.types];
      // Text dragged within the editor or a field is that field's own move.
      if (!types.includes("Files") && editable(e.target)) return;
      if (!types.some((t) => t === "Files" || t === "text/plain")) return;
      e.preventDefault();
      setDropping(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
    },
    onDrop: (e: DragEvent) => {
      setDropping(false);
      const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        applyPhoto(() => photoFromFile(file, file.name));
        return;
      }
      if (editable(e.target)) return;
      e.preventDefault();
      const text = e.dataTransfer.getData("text/plain");
      if (text) take(text);
    },
  };

  const draw = useCallback(
    async (withFont: boolean, uid: string) => {
      const hl = await highlight(code || " ", codeLang, look.theme);
      const measure = await monoMeasurer(look.fontSize);
      const fontCss = withFont ? await embeddedFontCss() : undefined;
      return renderSnap(hl, look, measure, { uid, fontCss, photo });
    },
    [code, codeLang, look, photo],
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
    return toPng(r.svg, r.width, r.height, look.scale);
  };

  const work = useBusy();
  const copyImage = async () => {
    if (await copyPng(pngOf())) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } else {
      toast("This window cannot put images on the clipboard. Save the PNG instead.");
    }
  };

  const save = async (make: () => Promise<Blob>, name: string) => {
    try {
      const where = await savePicture(await make(), name);
      if (where && inTauri()) toast(`Saved ${where.split(/[\\/]/).pop()}`);
    } catch (error) {
      toast(
        `Could not save the picture: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  const savePng = () => save(pngOf, fileName("png"));
  const saveSvg = () =>
    save(async () => {
      const r = await draw(true, "snap");
      return new Blob([r.svg], { type: "image/svg+xml" });
    }, fileName("svg"));

  const segment = (on: boolean) =>
    `h-8 flex-1 px-2 ${on ? "bg-ink text-pane font-semibold" : "text-ink-2 hover:bg-hover"}`;

  return (
    <div className="relative flex h-full flex-col" {...drop}>
      {dropping ? (
        <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-focus bg-pane/85 text-[15px] font-semibold">
          Drop an image for the background, or code to snap it
        </div>
      ) : null}
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) applyPhoto(() => photoFromFile(file, file.name));
        }}
      />
      <PageHeader
        title="Snap"
        detail="Turn code into a picture for a chat, a post or a slide."
        actions={
          <>
            <Button
              disabled={!code || (work.running !== null && !work.busy("svg"))}
              busy={work.busy("svg")}
              onClick={() => work.run("svg", saveSvg)}
            >
              <FileCode2 size={15} aria-hidden />
              SVG
            </Button>
            <Button
              disabled={!code || (work.running !== null && !work.busy("png"))}
              busy={work.busy("png")}
              onClick={() => work.run("png", savePng)}
            >
              <Download size={15} aria-hidden />
              PNG
            </Button>
            <Button
              variant="primary"
              disabled={!code || (work.running !== null && !work.busy("copy"))}
              busy={work.busy("copy")}
              onClick={() => work.run("copy", copyImage)}
            >
              {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
              {copied ? "Copied" : "Copy image"}
            </Button>
          </>
        }
      />
      <div className="flex min-h-0 flex-1">
        {panel.collapsed ? (
          <div className="flex shrink-0 flex-col items-center border-r border-line px-1.5 py-3">
            <button
              type="button"
              onClick={() => panel.setCollapsed(false)}
              aria-label="Show the look settings"
              title="Show the look settings"
              className="rounded-md p-1.5 text-ink-2 hover:bg-hover hover:text-ink"
            >
              <SlidersHorizontal size={16} aria-hidden />
            </button>
          </div>
        ) : (
          <>
            <form
              aria-label="Look"
              style={{ width: panel.size }}
              className="shrink-0 space-y-5 overflow-y-auto border-r border-line px-5 pt-3 pb-5 scrollbar-thin max-[860px]:hidden"
              onSubmit={(e) => e.preventDefault()}
            >
              <div className="-mb-2 flex items-center justify-between">
                <span className="text-[12px] font-semibold text-ink-3">Look</span>
                <button
                  type="button"
                  onClick={() => panel.setCollapsed(true)}
                  aria-label="Hide the look settings"
                  title="Hide the look settings"
                  className="rounded-md p-1 text-ink-3 hover:bg-hover hover:text-ink"
                >
                  <PanelLeftClose size={15} aria-hidden />
                </button>
              </div>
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
                  <button
                    type="button"
                    title={photo ? `Photo: ${photo.name}` : "Add a photo"}
                    aria-label={photo ? "Photo" : "Add a photo"}
                    aria-pressed={look.background === "photo"}
                    onClick={() =>
                      photo
                        ? setLook({ background: "photo", padding: look.padding || 64 })
                        : photoInput.current?.click()
                    }
                    className={`flex aspect-[8/5] items-center justify-center overflow-hidden rounded-md border-2 ${look.background === "photo" ? "border-ink" : "border-dashed border-line-strong hover:border-ink-3"}`}
                  >
                    {photo ? (
                      <img src={photo.url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <ImagePlus size={16} className="text-ink-3" aria-hidden />
                    )}
                  </button>
                </div>
                {look.background === "photo" ? (
                  <div className="mt-3 space-y-3 rounded-lg border border-line p-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" onClick={() => photoInput.current?.click()}>
                        <ImagePlus size={14} aria-hidden />
                        Choose image
                      </Button>
                      <Button size="sm" onClick={() => applyPhoto(wallpaper)}>
                        <Monitor size={14} aria-hidden />
                        Use my wallpaper
                      </Button>
                    </div>
                    <p className="text-[12.5px] text-ink-3">
                      {photo
                        ? `${photo.name}, ${photo.w} × ${photo.h}. You can also drop an image here.`
                        : "Choose an image, use your wallpaper, or drop an image here."}
                      {inTauri() ? "" : " The preview stands in a sample for your wallpaper."}
                    </p>
                    <Slider
                      label="Blur"
                      value={look.photoBlur}
                      min={0}
                      max={40}
                      step={2}
                      onChange={(photoBlur) => setLook({ photoBlur })}
                    />
                    <Slider
                      label="Darken"
                      value={Math.round(look.photoDim * 100)}
                      min={0}
                      max={80}
                      step={5}
                      unit="%"
                      onChange={(v) => setLook({ photoDim: v / 100 })}
                    />
                  </div>
                ) : null}
              </fieldset>

              <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
                <legend className={field}>Picture size</legend>
                <select
                  aria-label="Picture size"
                  value={sizeId}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (id === "custom") setLook({ size: look.size ?? { w: 1600, h: 900 } });
                    else setLook({ size: SIZES.find((z) => z.id === id)?.size ?? null });
                  }}
                  className={select}
                >
                  {SIZES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.title}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
                {sizeId === "custom" && look.size ? (
                  <span className="flex items-center gap-1.5">
                    <NumberBox
                      label="Width"
                      value={look.size.w}
                      onChange={(w) => look.size && setLook({ size: { ...look.size, w } })}
                    />
                    <span className="text-ink-3">×</span>
                    <NumberBox
                      label="Height"
                      value={look.size.h}
                      onChange={(h) => look.size && setLook({ size: { ...look.size, h } })}
                    />
                  </span>
                ) : null}
                <p className="text-[12.5px] text-ink-3">
                  {look.size
                    ? "Long lines wrap to fit. Lines that run past the bottom are left out."
                    : "The picture grows with the code."}
                </p>
                <span className="block">
                  <span className="mb-1 block text-[13px] text-ink-2" id="scale-label">
                    PNG sharpness
                  </span>
                  <span
                    role="radiogroup"
                    aria-labelledby="scale-label"
                    className="flex overflow-hidden rounded-md border border-line-strong"
                  >
                    {[1, 2, 3, 4].map((n) => (
                      // biome-ignore lint/a11y/useSemanticElements: a segmented control, styled as buttons
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={look.scale === n}
                        onClick={() => setLook({ scale: n })}
                        className={segment(look.scale === n)}
                      >
                        {n}x
                      </button>
                    ))}
                  </span>
                </span>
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
            <ResizeHandle pane={panel} label="Look settings width" className="max-[860px]:hidden" />
          </>
        )}

        <section aria-label="Code and preview" className="flex min-h-0 min-w-0 flex-1 flex-col">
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
            <span id="paste-hint" className={sample ? "text-warn" : "text-ink-3"}>
              {sample
                ? "This is sample code: the preview cannot read your clipboard. Press ⌘V to paste yours."
                : clipboardReady
                  ? "You have something copied."
                  : "Or press ⌘V anywhere on this screen."}
            </span>
            <label
              className="flex items-center gap-1.5 text-ink-2"
              title="Drop the indent the code shares and blank lines at the start and end"
            >
              <input
                type="checkbox"
                checked={tidyPaste}
                onChange={(e) => setTidyPaste(e.target.checked)}
              />
              Tidy on paste
            </label>
            <span className="ml-auto flex items-center gap-1">
              {code ? (
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => {
                    setCode("");
                    editorPane.setCollapsed(false);
                    setTimeout(() => editor.current?.focus());
                  }}
                >
                  <Trash2 size={14} aria-hidden />
                  Clear
                </Button>
              ) : null}
              <Button
                variant="quiet"
                size="sm"
                aria-expanded={!editorPane.collapsed}
                onClick={editorPane.toggle}
              >
                {editorPane.collapsed ? (
                  <ChevronDown size={14} aria-hidden />
                ) : (
                  <ChevronUp size={14} aria-hidden />
                )}
                {editorPane.collapsed ? "Show code" : "Hide code"}
              </Button>
            </span>
          </div>
          {editorPane.collapsed ? null : (
            <>
              <div style={{ height: editorPane.size }} className="shrink-0 px-5 pt-4 pb-3">
                <textarea
                  ref={editor}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setSample(false);
                  }}
                  onPaste={(e) => {
                    // Replacing everything counts as a fresh paste, so it is tidied too.
                    const el = e.currentTarget;
                    const text = e.clipboardData.getData("text/plain");
                    if (text && el.selectionStart === 0 && el.selectionEnd === el.value.length) {
                      e.preventDefault();
                      take(text);
                    }
                  }}
                  spellCheck={false}
                  aria-label="Code"
                  placeholder="Paste or type code here"
                  className="block h-full w-full resize-none rounded-lg border border-line bg-raised px-4 py-3 font-mono text-[13px] leading-[1.55] outline-none scrollbar-thin placeholder:font-sans placeholder:text-ink-3 focus:border-line-strong focus:outline-2 focus:outline-focus"
                />
              </div>
              <ResizeHandle pane={editorPane} label="Code editor height" axis="y" />
            </>
          )}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-auto border-t border-line px-5 py-6 scrollbar-thin">
            {rendered ? (
              <>
                <div
                  role="img"
                  aria-label="Preview of the picture"
                  className="checker max-h-full max-w-full overflow-hidden rounded-sm [&>svg]:block [&>svg]:h-auto [&>svg]:max-h-[calc(100vh-260px)] [&>svg]:w-auto [&>svg]:max-w-full"
                  // The SVG is built by renderSnap from escaped text, never from raw markup.
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
                  dangerouslySetInnerHTML={{ __html: rendered.svg }}
                />
                <p className="text-[12.5px] text-ink-3">
                  {rendered.width * look.scale} × {rendered.height * look.scale} px PNG
                  {rendered.hidden > 0 ? (
                    <span className="text-warn">
                      {" "}
                      · {rendered.hidden} {rendered.hidden === 1 ? "line does" : "lines do"} not
                      fit. Pick a taller size or a smaller font.
                    </span>
                  ) : null}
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

function NumberBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Math.round(Number(draft));
    if (Number.isFinite(n) && n >= 320 && n <= 4096) onChange(n);
    else setDraft(String(value));
  };
  return (
    <input
      inputMode="numeric"
      aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className="h-8 w-full min-w-0 rounded-md border border-line-strong bg-pane px-2 text-center tabular-nums outline-none focus:outline-2 focus:outline-focus"
    />
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = "px",
  onChange,
}: {
  label: string;
  unit?: string;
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
        <span className="font-normal text-ink-3 tabular-nums">
          {value}
          {unit}
        </span>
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

function editable(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input, textarea, [contenteditable]") !== null;
}
