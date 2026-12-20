import { copyPng, download, embeddedFontCss, monoMeasurer, toPng } from "@snap/export";
import { type CodeLang, detectLang, type Highlighted, highlight, LANGS } from "@snap/highlight";
import { type Rendered, renderSnap } from "@snap/render";
import { tidy } from "@snap/text";
import {
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { creditFor } from "./brand";
import { Footer, TopBar } from "./Chrome";
import { EDITOR_HREF, IN_PREVIEW, PENDING_KEY } from "./config";
import { Editor } from "./Editor";
import { fetchGithubFile, GithubError, type GithubFile, pageUrl, parseGithubLink } from "./github";
import { Inspector, type Scale } from "./Inspector";
import { lookOf } from "./look";
import { SAMPLE } from "./sample";
import { decodeShot, encodeShot, FIRST, MAX_LINK, type Shot, unshareable } from "./share";
import { dropToCorner } from "./shutter";

const MAX_SIDE = 16_000;
const TOO_BIG = "This picture is too tall for a PNG. Save it as SVG, or show fewer lines.";

interface Source {
  file: GithubFile;
  cut: number;
}

function editable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Settings changed by dragging, whose many small changes undo as one. */
const SLIDERS = new Set(["padding", "fontSize", "width"]);

const CODE_W_KEY = "chup.codeWidth";
const CODE_W_MIN = 260;
const CODE_W_DEFAULT = 400;

export function Studio() {
  const [shot, setShot] = useState<Shot>({ ...FIRST, code: SAMPLE });
  const [source, setSource] = useState<Source | null>(null);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  const [colors, setColors] = useState<Highlighted | null>(null);
  const [scale, setScale] = useState<Scale>(2);

  // The code column can be dragged wider or narrower; its width is kept for the next visit.
  const studioRef = useRef<HTMLElement>(null);
  const [codeW, setCodeW] = useState(() => {
    // Storage can be blocked (private windows, strict settings); the default width still works.
    let saved = Number.NaN;
    try {
      saved = Number(localStorage.getItem(CODE_W_KEY));
    } catch {
      /* use the default */
    }
    return Number.isFinite(saved) && saved >= CODE_W_MIN ? saved : CODE_W_DEFAULT;
  });
  const [resizing, setResizing] = useState(false);
  // The widest the code may get: the studio less the inspector and room for the picture.
  const codeWMax = useCallback(() => {
    const studio = studioRef.current;
    const total = studio?.clientWidth ?? window.innerWidth;
    const inspector = studio?.querySelector<HTMLElement>(".inspector")?.offsetWidth ?? 320;
    return Math.max(CODE_W_MIN, total - inspector - 360);
  }, []);
  const [codeMax, setCodeMax] = useState(CODE_W_DEFAULT);
  useEffect(() => {
    const studio = studioRef.current;
    if (!studio) return;
    const watch = new ResizeObserver(() => setCodeMax(codeWMax()));
    watch.observe(studio);
    return () => watch.disconnect();
  }, [codeWMax]);
  const keepCodeW = (w: number) => {
    const next = Math.round(Math.min(codeWMax(), Math.max(CODE_W_MIN, w)));
    setCodeW(next);
    try {
      localStorage.setItem(CODE_W_KEY, String(next));
    } catch {
      /* the width lasts for this visit only */
    }
  };
  const startCodeResize = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = Math.min(codeW, codeWMax());
    setResizing(true);
    const move = (ev: globalThis.PointerEvent) => keepCodeW(w0 + ev.clientX - x0);
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      setResizing(false);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };
  const [dropping, setDropping] = useState(false);

  // Undo and redo cover the look of the picture; the code field keeps its own undo.
  const printRef = useRef<HTMLDivElement>(null);
  const past = useRef<Shot[]>([]);
  const future = useRef<Shot[]>([]);
  const lastPush = useRef({ at: 0, keys: "" });
  const [, setSteps] = useState(0);
  const current = useRef(shot);
  current.current = shot;
  const remember = useCallback(() => {
    past.current = [...past.current.slice(-99), current.current];
    future.current = [];
    lastPush.current = { at: 0, keys: "" };
    setSteps((n) => n + 1);
  }, []);
  const set = useCallback((patch: Partial<Shot>, quiet = false) => {
    // A change that brings new code (typing, a file, a link) is not a step to undo.
    if (!quiet && !("code" in patch)) {
      const keys = Object.keys(patch).sort().join(",");
      const now = Date.now();
      // A slider or an edge drag sends many changes to one number; keep them as one step.
      const sliding = SLIDERS.has(keys);
      const same = sliding && keys === lastPush.current.keys && now - lastPush.current.at < 600;
      if (!same) {
        past.current = [...past.current.slice(-99), current.current];
        future.current = [];
        setSteps((n) => n + 1);
      }
      lastPush.current = { at: now, keys };
    }
    setShot((s) => ({ ...s, ...patch }));
  }, []);
  const step = useCallback((back: boolean) => {
    const from = back ? past : future;
    const to = back ? future : past;
    const target = from.current.at(-1);
    if (!target) return;
    const now = current.current;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, now];
    lastPush.current = { at: 0, keys: "" };
    setShot((s) => {
      const lines = s.code.split("\n").length;
      return {
        ...target,
        code: s.code,
        lang: s.lang,
        title: s.title,
        marks: target.marks.filter((n) => n <= lines),
      };
    });
    setSteps((n) => n + 1);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== "z" && k !== "y") return;
      const el = document.activeElement;
      if (
        el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement && el.type === "text")
      )
        return;
      e.preventDefault();
      step(!(k === "y" || e.shiftKey));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);
  const say = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 3200);
  }, []);

  const detected = useMemo(() => detectLang(shot.code), [shot.code]);
  const lang: CodeLang = shot.lang === "auto" ? detected : shot.lang;

  // Every change to the code bumps this. Work that finishes later (a GitHub fetch, a share
  // link, a dropped file) only lands if nothing changed the code while it ran.
  const version = useRef(0);
  // Counts GitHub fetches alone, so the Opening… state clears when the newest fetch ends,
  // even if an edit made its result stale in the meantime.
  const fetches = useRef(0);

  const openGithub = useCallback(
    async (file: GithubFile) => {
      const mine = ++version.current;
      const ticket = ++fetches.current;
      setLoading(true);
      setProblem(null);
      try {
        const got = await fetchGithubFile(file);
        if (version.current !== mine) return;
        set({ code: got.code, lang: got.lang ?? "auto", title: got.name, marks: [] });
        setSource({ file, cut: got.cut });
        setLink("");
      } catch (error) {
        if (version.current !== mine) return;
        setProblem(error instanceof GithubError ? error.message : "Could not open that link.");
      } finally {
        if (fetches.current === ticket) setLoading(false);
      }
    },
    [set],
  );

  const openShare = useCallback((hash: string) => {
    const mine = ++version.current;
    decodeShot(hash).then((got) => {
      if (version.current !== mine) return;
      if (got) {
        setShot(got);
        setSource(null);
        setProblem(null);
      } else setProblem("This share link is damaged. The sample code is shown instead.");
    });
  }, []);

  // Another share link opened in this tab, from history or a pasted address.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.startsWith("#s=")) openShare(window.location.hash);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [openShare]);

  // A share link (#s=…) or a GitHub path in the address opens straight away.
  useEffect(() => {
    const { pathname, hash } = window.location;
    if (hash.startsWith("#s=")) {
      openShare(hash);
      return;
    }
    const pending = sessionStorage.getItem(PENDING_KEY);
    if (pending) {
      sessionStorage.removeItem(PENDING_KEY);
      const file = parseGithubLink(pending);
      if (file) openGithub(file);
      return;
    }
    if (pathname.length > 1 && pathname !== "/editor") {
      const file = parseGithubLink(pathname + hash);
      if (file) openGithub(file);
      else setProblem("This address is not a GitHub file. Paste a link to a file above.");
    }
  }, [openGithub, openShare]);

  const takeText = useCallback(
    (text: string) => {
      const file = parseGithubLink(text);
      if (file) {
        openGithub(file);
        return;
      }
      version.current++;
      set({ code: tidy(text), lang: "auto", marks: [] });
      setSource(null);
      setProblem(null);
    },
    [openGithub, set],
  );

  // Pasting anywhere outside a field takes the code, or opens a GitHub link.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (editable(e.target)) return;
      const text = e.clipboardData?.getData("text/plain");
      if (text?.trim()) {
        e.preventDefault();
        takeText(text);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [takeText]);

  const draw = useCallback(
    async (withFont: boolean, uid: string) => {
      const hl = await highlight(shot.code || " ", lang, shot.theme);
      const measure = await monoMeasurer(shot.fontSize);
      const fontCss = withFont ? await embeddedFontCss() : undefined;
      return renderSnap(hl, lookOf(shot), measure, {
        uid,
        fontCss,
        credit: shot.credit ? creditFor(shot.background) : null,
      });
    },
    [shot, lang],
  );

  useEffect(() => {
    let live = true;
    highlight(shot.code || " ", lang, shot.theme)
      .then((h) => live && setColors(h))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [shot.code, shot.theme, lang]);

  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      draw(false, "chup-preview")
        .then((r) => live && setRendered(r))
        .catch(() => undefined);
    }, 60);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [draw]);

  const name = (ext: string) =>
    `${(shot.title || "chup").replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "chup"}.${ext}`;
  // Browsers refuse canvases past about 16,000 px a side, so a very tall picture is drawn
  // at a smaller scale, or refused with a reason.
  const png = async () => {
    const r = await draw(true, "chup");
    const fits = Math.min(scale, MAX_SIDE / r.width, MAX_SIDE / r.height);
    if (fits < 1) throw new Error(TOO_BIG);
    return toPng(r.svg, r.width, r.height, fits);
  };
  const tooTall = rendered
    ? Math.min(MAX_SIDE / rendered.width, MAX_SIDE / rendered.height) < scale
    : false;

  const copyImage = async () => {
    setFlash((n) => n + 1);
    const job = png();
    if (await copyPng(job)) {
      say(tooTall ? "Copied the picture, at a smaller scale to fit." : "Copied the picture.");
      const el = printRef.current;
      if (el) dropToCorner(await job, el.getBoundingClientRect());
      return;
    }
    try {
      await job;
      say("This browser can't copy pictures. Save a PNG instead.");
    } catch (error) {
      say(error instanceof Error && error.message === TOO_BIG ? TOO_BIG : "Couldn't make the PNG.");
    }
  };
  const savePng = async () => {
    try {
      download(await png(), name("png"));
      say(tooTall ? "Saved the PNG, at a smaller scale to fit." : "Saved the PNG.");
    } catch (error) {
      say(error instanceof Error && error.message === TOO_BIG ? TOO_BIG : "Couldn't make the PNG.");
    }
  };
  const saveSvg = async () => {
    const r = await draw(true, "chup");
    download(new Blob([r.svg], { type: "image/svg+xml" }), name("svg"));
    say("Saved the SVG.");
  };
  const copyLink = async () => {
    const why = unshareable(shot);
    if (why) {
      say(why);
      return;
    }
    const hash = await encodeShot(shot);
    const url = IN_PREVIEW
      ? `${window.location.href.split("#")[0]}${hash}`
      : `${window.location.origin}${EDITOR_HREF}${hash}`;
    if (url.length > MAX_LINK) {
      say("This code is too long for a link. Share the picture instead.");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      if (!IN_PREVIEW) window.history.replaceState(null, "", `${EDITOR_HREF}${hash}`);
      say("Copied a link that opens this picture.");
    } catch {
      say("This browser blocked copying the link.");
    }
  };

  // ⌘⇧C or Ctrl+Shift+C copies the picture from anywhere on the page.
  const copyRef = useRef(copyImage);
  copyRef.current = copyImage;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        copyRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Dragging an edge of the picture changes the space around the window.
  const [dragging, setDragging] = useState<number | null>(null);
  const startPadDrag = (e: PointerEvent<HTMLSpanElement>, side: 1 | -1) => {
    const el = printRef.current;
    if (!el || !rendered) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const ratio = rendered.width / el.clientWidth;
    const x0 = e.clientX;
    const p0 = shot.padding;
    setDragging(p0);
    // The whole drag is one step to undo, recorded once the padding first changes.
    let moved = false;
    const move = (ev: globalThis.PointerEvent) => {
      const next = Math.round(Math.min(160, Math.max(0, p0 + (ev.clientX - x0) * side * ratio)));
      if (next === p0 && !moved) return;
      if (!moved) remember();
      moved = true;
      set({ padding: next }, true);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      setDragging(null);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    const file = parseGithubLink(link);
    if (file) openGithub(file);
    else
      setProblem(
        "This isn't a link to a file on GitHub. Open the file on GitHub and copy its address.",
      );
  };

  const drop = {
    onDragOver: (e: DragEvent) => {
      const types = [...e.dataTransfer.types];
      if (!types.includes("Files") && editable(e.target)) return;
      if (!types.some((t) => t === "Files" || t === "text/plain")) return;
      e.preventDefault();
      setDropping(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
    },
    onDrop: async (e: DragEvent) => {
      setDropping(false);
      const file = e.dataTransfer.files[0];
      if (file) {
        e.preventDefault();
        if (file.size > 256 * 1024 || file.type.startsWith("image/")) {
          say("Drop a text file of code up to 256 KB.");
          return;
        }
        const mine = ++version.current;
        const text = await file.text();
        if (version.current !== mine) return;
        takeText(text);
        set({ title: file.name });
        return;
      }
      if (editable(e.target)) return;
      e.preventDefault();
      const text = e.dataTransfer.getData("text/plain");
      if (text) takeText(text);
    },
  };

  const langLabel = LANGS.find((x) => x.id === detected)?.title ?? detected;
  const shortcut = mac ? "⌘⇧C" : "Ctrl+Shift+C";

  return (
    <div className={`page page-editor${resizing ? " resizing" : ""}`} {...drop}>
      {dropping ? (
        <div className="dropzone">
          <p className="dropzone-text">Drop to make a picture of this code</p>
        </div>
      ) : null}

      <TopBar>
        <form className="linkbar" onSubmit={submitLink}>
          <label htmlFor="link" className="sr-only">
            GitHub file link
          </label>
          <svg className="linkbar-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.34c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.22 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z" />
          </svg>
          <input
            id="link"
            className="linkbar-field"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Paste a link to a file on GitHub"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <button type="submit" className="linkbar-go" disabled={loading || !link.trim()}>
            {loading ? "Opening…" : "Open"}
          </button>
        </form>
      </TopBar>

      {problem ? (
        <p className="problem" role="alert">
          {problem}
        </p>
      ) : null}

      <main
        className="studio"
        ref={studioRef}
        style={{ "--code-w": `${codeW}px` } as CSSProperties}
      >
        <section className="pane code-pane" aria-label="Code">
          <div className="pane-head">
            <label htmlFor="lang" className="sr-only">
              Language
            </label>
            <select
              id="lang"
              className="bare-select"
              value={shot.lang}
              onChange={(e) => set({ lang: e.target.value as Shot["lang"] })}
            >
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id === "auto" ? `${langLabel}, detected` : l.title}
                </option>
              ))}
            </select>
            <span className="pane-meta">{shot.code.split("\n").length} lines</span>
          </div>
          <Editor
            code={shot.code}
            colors={colors}
            marks={shot.marks}
            onChange={(code) => {
              version.current++;
              const count = code.split("\n").length;
              set({ code, marks: shot.marks.filter((n) => n <= count) });
              setSource(null);
            }}
            onMarks={(marks) => set({ marks })}
          />
          {/* biome-ignore lint/a11y/useSemanticElements: an hr can't be focused or dragged; this is the ARIA window splitter. */}
          <div
            className="pane-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Width of the code"
            aria-valuemin={CODE_W_MIN}
            aria-valuemax={codeMax}
            aria-valuenow={Math.min(codeW, codeMax)}
            tabIndex={0}
            title="Drag to resize. Double-click to reset."
            onPointerDown={startCodeResize}
            onDoubleClick={() => keepCodeW(CODE_W_DEFAULT)}
            onKeyDown={(e) => {
              const by = e.shiftKey ? 64 : 16;
              const now = Math.min(codeW, codeWMax());
              if (e.key === "ArrowRight") keepCodeW(now + by);
              else if (e.key === "ArrowLeft") keepCodeW(now - by);
              else if (e.key === "Home") keepCodeW(CODE_W_MIN);
              else if (e.key === "End") keepCodeW(codeWMax());
              else return;
              e.preventDefault();
            }}
          />
        </section>

        <section className="canvas" aria-label="Picture">
          <div className="canvas-head">
            <span className="pane-meta">
              {rendered ? `${rendered.width} × ${rendered.height}` : ""}
            </span>
            <div className="history">
              <button
                type="button"
                className="icon-button"
                onClick={() => step(true)}
                disabled={past.current.length === 0}
                aria-label="Undo"
                title="Undo"
                aria-keyshortcuts="Control+Z Meta+Z"
              >
                <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                  <path
                    d="M7 5 3 9l4 4M3.5 9H12a5 5 0 0 1 0 10h-2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => step(false)}
                disabled={future.current.length === 0}
                aria-label="Redo"
                title="Redo"
                aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
              >
                <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                  <path
                    d="m13 5 4 4-4 4M16.5 9H8a5 5 0 0 0 0 10h2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
            <button
              type="button"
              className="shutter"
              onClick={copyImage}
              aria-keyshortcuts="Control+Shift+C Meta+Shift+C"
            >
              Copy picture
              <kbd>{shortcut}</kbd>
            </button>
            <button
              type="button"
              className="icon-button more-export"
              popoverTarget="export-menu"
              aria-label="More ways to export"
              title="More ways to export"
            >
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                <path
                  d="m5 8 5 5 5-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div id="export-menu" popover="auto" className="pop export-menu">
              {[
                { label: "Save PNG", run: savePng },
                { label: "Save SVG", run: saveSvg },
                { label: "Copy link", run: copyLink },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    document.getElementById("export-menu")?.hidePopover();
                    item.run();
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="canvas-body">
            <div className={`print-wrap${dragging !== null ? " dragging" : ""}`}>
              <div
                key={flash}
                ref={printRef}
                className={`print${shot.background === "none" ? " checker" : ""}${flash ? " flash" : ""}`}
                style={
                  rendered
                    ? ({
                        "--w": rendered.width,
                        "--ar": rendered.width / rendered.height,
                      } as CSSProperties)
                    : undefined
                }
                // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG and escapes every piece of text it draws.
                dangerouslySetInnerHTML={{ __html: rendered?.svg ?? "" }}
              />
              {(["left", "right"] as const).map((side) => (
                <span
                  key={side}
                  className={`pad-handle pad-${side}`}
                  role="slider"
                  tabIndex={0}
                  aria-label="Space around the window"
                  aria-valuemin={0}
                  aria-valuemax={160}
                  aria-valuenow={shot.padding}
                  onPointerDown={(e) => startPadDrag(e, side === "left" ? -1 : 1)}
                  onKeyDown={(e) => {
                    const by = e.shiftKey ? 16 : 4;
                    if (e.key === "ArrowRight" || e.key === "ArrowUp")
                      set({ padding: Math.min(160, shot.padding + by) });
                    else if (e.key === "ArrowLeft" || e.key === "ArrowDown")
                      set({ padding: Math.max(0, shot.padding - by) });
                    else return;
                    e.preventDefault();
                  }}
                />
              ))}
              {dragging !== null ? (
                <span className="pad-badge">Space {shot.padding} px</span>
              ) : null}
            </div>
          </div>
          {source || rendered?.hidden ? (
            <div className="canvas-foot">
              {source ? (
                <p className="canvas-note">
                  From{" "}
                  <a href={pageUrl(source.file)} target="_blank" rel="noreferrer">
                    {source.file.owner}/{source.file.repo}
                  </a>
                  {source.file.lines
                    ? `, lines ${source.file.lines[0]} to ${source.file.lines[1]}.`
                    : source.cut
                      ? `, first ${shot.code.split("\n").length} lines. Add #L10-L40 to the link for other lines.`
                      : "."}
                </p>
              ) : null}
              {rendered?.hidden ? (
                <p className="canvas-note">
                  {rendered.hidden === 1 ? "1 line doesn't" : `${rendered.hidden} lines don't`} fit
                  this size. Choose Fit the code under Layout to show all of them.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <Inspector
          shot={shot}
          set={set}
          scale={scale}
          setScale={setScale}
          outSize={rendered ? { width: rendered.width, height: rendered.height } : null}
          onSavePng={savePng}
          onSaveSvg={saveSvg}
          onCopyLink={copyLink}
        />
      </main>

      <Footer />

      <div className="mobile-bar">
        <button type="button" className="ghost" onClick={savePng}>
          Save PNG
        </button>
        <button type="button" className="shutter" onClick={copyImage}>
          Copy picture
        </button>
      </div>

      <div className="toast" role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
