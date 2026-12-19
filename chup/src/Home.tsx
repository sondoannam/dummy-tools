import { copyPng, embeddedFontCss, monoMeasurer, toPng } from "@snap/export";
import { highlight, type ThemeId } from "@snap/highlight";
import { type Frame, type Rendered, renderSnap } from "@snap/render";
import {
  type CSSProperties,
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { creditFor } from "./brand";
import { Footer, TopBar } from "./Chrome";
import { EDITOR_HREF, IN_PREVIEW, PENDING_KEY } from "./config";
import { parseGithubLink } from "./github";
import { Landing } from "./Landing";
import { ReelStrip } from "./Reel";
import { encodeShot, FIRST } from "./share";
import { dropToCorner } from "./shutter";

const DEMO_CODE = `export function debounce<T extends unknown[]>(
  run: (...args: T) => void,
  wait = 200,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: T) => {
    clearTimeout(timer);
    timer = setTimeout(() => run(...args), wait);
  };
}`;

interface Look {
  id: string;
  title: string;
  theme: ThemeId;
  background: string;
  frame: Frame;
}

/** A few finished looks to flip through in the hero. */
const LOOKS: Look[] = [
  { id: "dawn", title: "Ridge at dawn", theme: "tokyo-night", background: "ridge", frame: "mac" },
  { id: "karst", title: "Karst bay", theme: "everforest-dark", background: "karsts", frame: "mac" },
  { id: "synth", title: "Synthwave", theme: "rose-pine", background: "synthwave", frame: "mac" },
  {
    id: "lacquer",
    title: "Lacquer",
    theme: "kanagawa-wave",
    background: "lacquer",
    frame: "windows",
  },
  { id: "city", title: "City at night", theme: "dracula", background: "city", frame: "mac" },
  { id: "topo", title: "Topography", theme: "github-light", background: "topo", frame: "none" },
];

const MARKS = [7, 8];
/**
 * The hero's picture keeps one size for every look, so nothing below it moves. Phones get a
 * narrower frame with less space around the window, so the code stays big enough to read.
 */
const WIDE = { w: 1120, h: 630, padding: 56 };
const NARROW = { w: 780, h: 600, padding: 24 };
const STAGE_LINES = 15;
const CYCLE_MS = 5200;

interface Layer {
  key: string;
  svg: string;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  useEffect(() => {
    const q = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!q) return;
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function Home() {
  const [look, setLook] = useState(LOOKS[0]);
  const [code, setCode] = useState(DEMO_CODE);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [box, setBox] = useState<Rendered["text"] | null>(null);
  const [fg, setFg] = useState("#c0caf5");
  const [touched, setTouched] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [maxCols, setMaxCols] = useState(80);
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const [STAGE, setStage] = useState(() => (window.innerWidth < 700 ? NARROW : WIDE));
  useEffect(() => {
    const q = window.matchMedia("(max-width: 699px)");
    const on = () => setStage(q.matches ? NARROW : WIDE);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);

  // Draws the hero's picture for a look and some code, with the font inside when it is saved.
  const drawHero = useCallback(
    async (l: Look, text: string, withFont: boolean) => {
      const hl = await highlight(text || " ", "typescript", l.theme);
      const measure = await monoMeasurer(18);
      const fontCss = withFont ? await embeddedFontCss() : undefined;
      const r = renderSnap(
        hl,
        {
          background: l.background,
          frame: l.frame,
          padding: STAGE.padding,
          fontSize: 18,
          lineNumbers: true,
          title: l.frame === "none" ? "" : "debounce.ts",
          shadow: true,
          photoBlur: 0,
          photoDim: 0,
          size: { w: STAGE.w, h: STAGE.h },
          // The sample's marked lines only make sense for the sample.
          marks: text === DEMO_CODE ? MARKS : [],
          markStyle: "highlight",
        },
        measure,
        { uid: `hero-${l.id}-${STAGE.w}`, fontCss, credit: creditFor(l.background) },
      );
      // The widest line that fits without wrapping, so the text field never wraps differently.
      const room = STAGE.w - STAGE.padding * 2 - 44 - (measure("99") + 18);
      return { r, hl, cols: Math.max(20, Math.floor(room / measure("0"))) };
    },
    [STAGE],
  );

  // Draws the picture. A new look fades in over the old one; typing redraws in place.
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(
      async () => {
        try {
          const { r, hl, cols } = await drawHero(look, code, false);
          if (!live) return;
          setBox(r.text);
          setFg(hl.fg);
          setMaxCols(cols);
          setLayers((old) => {
            const top = old.at(-1);
            if (top && top.key === look.id)
              return [...old.slice(0, -1), { key: look.id, svg: r.svg }];
            return [...old.slice(-1), { key: look.id, svg: r.svg }];
          });
        } catch {
          /* the old picture stays */
        }
      },
      code === DEMO_CODE ? 0 : 40,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [look, code, drawHero]);

  // The faded-out picture leaves once the new one is fully in.
  useEffect(() => {
    if (layers.length < 2) return;
    const t = window.setTimeout(() => setLayers((old) => old.slice(-1)), reduced ? 0 : 520);
    return () => window.clearTimeout(t);
  }, [layers, reduced]);

  // Flips through the looks on its own until the reader picks one or types.
  useEffect(() => {
    if (touched || reduced) return;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      setLook((l) => LOOKS[(LOOKS.indexOf(l) + 1) % LOOKS.length]);
    }, CYCLE_MS);
    return () => window.clearInterval(t);
  }, [touched, reduced]);

  // "Edit this picture" opens the editor with exactly this look and code.
  const [editHref, setEditHref] = useState(EDITOR_HREF);
  useEffect(() => {
    let live = true;
    encodeShot({
      ...FIRST,
      code,
      lang: "typescript",
      theme: look.theme,
      background: look.background,
      frame: look.frame,
      padding: STAGE.padding,
      fontSize: 18,
      lineNumbers: true,
      title: look.frame === "none" ? "" : "debounce.ts",
      marks: code === DEMO_CODE ? MARKS : [],
    })
      .then((hash) => {
        if (live) setEditHref(IN_PREVIEW ? hash : `${EDITOR_HREF}${hash}`);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [look, code, STAGE.padding]);

  const pick = (l: Look) => {
    setTouched(true);
    setLook(l);
  };

  // Keeps the code to what the stage holds without wrapping, so the text field and the picture keep the same rows.
  const fitStage = useCallback(
    (text: string) => {
      const lines = text.replace(/\t/g, "  ").split("\n");
      const kept = lines.slice(0, STAGE_LINES).map((l) => l.slice(0, maxCols));
      const cut =
        lines.length > STAGE_LINES || lines.some((l, i) => i < STAGE_LINES && l.length > maxCols);
      if (cut)
        setNote(
          `This picture holds ${STAGE_LINES} lines of up to ${maxCols} characters. The editor takes any length.`,
        );
      return { kept: kept.join("\n"), cut };
    },
    [maxCols],
  );

  const type = (text: string) => {
    setTouched(true);
    const { kept, cut } = fitStage(text);
    if (!cut) setNote(null);
    setCode(kept);
  };

  // A narrower stage (say, after a resize) holds fewer characters, so code typed earlier is cut again.
  useEffect(() => {
    const { kept, cut } = fitStage(code);
    if (cut) setCode(kept);
  }, [fitStage, code]);

  const copy = async () => {
    setTouched(true);
    const el = stage.current;
    if (el) {
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
    }
    // Drawn afresh, so the copy matches what is on screen even mid-redraw.
    const job = drawHero(look, code, true).then(({ r }) => toPng(r.svg, r.width, r.height, 2));
    const ok = await copyPng(job);
    setCopied(
      ok
        ? "Copied. Paste it anywhere."
        : "This browser can't copy pictures. Open the editor to save one.",
    );
    window.setTimeout(() => setCopied(null), 2600);
    if (ok && stage.current) dropToCorner(await job, stage.current.getBoundingClientRect());
  };

  const open = (e: FormEvent) => {
    e.preventDefault();
    if (!parseGithubLink(link)) {
      setProblem(
        "This isn't a link to a file on GitHub. Open the file on GitHub and copy its address.",
      );
      return;
    }
    sessionStorage.setItem(PENDING_KEY, link);
    window.location.href = EDITOR_HREF;
  };

  const pct = (n: number, of: number) => `${((n / of) * 100).toFixed(3)}%`;

  return (
    <div className="page home">
      <TopBar editorLink />

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Free, open source and private</p>
          <h1>
            Pictures of code,
            <br />
            made to be shared.
          </h1>
          <p className="hero-lede">
            Paste code or a link to a file on GitHub, pick a look, mark the lines that matter and
            copy a sharp PNG.
          </p>
          <div className="hero-actions">
            <a className="cta" href={EDITOR_HREF}>
              Open the editor
            </a>
            <form className="linkbar hero-link" onSubmit={open}>
              <label htmlFor="home-link" className="sr-only">
                GitHub file link
              </label>
              <input
                id="home-link"
                className="linkbar-field"
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setProblem(null);
                }}
                placeholder="or paste a GitHub file link"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
              />
              <button type="submit" className="linkbar-go" disabled={!link.trim()}>
                Open
              </button>
            </form>
          </div>
          {problem ? (
            <p className="hero-problem" role="alert">
              {problem}
            </p>
          ) : null}
        </div>

        <div className="stage-wrap">
          <div ref={stage} className="stage" style={{ aspectRatio: `${STAGE.w} / ${STAGE.h}` }}>
            {layers.map((l, i) => (
              <div
                key={l.key}
                className={`stage-layer${i === layers.length - 1 && layers.length > 1 ? " entering" : ""}`}
                // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG and escapes every piece of text it draws.
                dangerouslySetInnerHTML={{ __html: l.svg }}
              />
            ))}
            {box ? (
              <textarea
                className="stage-code"
                aria-label="Code in the picture. Type to change it."
                value={code}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !e.shiftKey) {
                    e.preventDefault();
                    const t = e.currentTarget;
                    const at = t.selectionStart;
                    type(`${code.slice(0, at)}  ${code.slice(t.selectionEnd)}`);
                    requestAnimationFrame(() => t.setSelectionRange(at + 2, at + 2));
                  }
                }}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                wrap="off"
                style={
                  {
                    left: pct(box.x, STAGE.w),
                    top: pct(box.y, STAGE.h),
                    width: pct(box.width + 40, STAGE.w),
                    height: pct(box.height, STAGE.h),
                    "--fg": fg,
                    "--size": (18 / STAGE.w).toFixed(5),
                    "--line": (box.lineHeight / STAGE.w).toFixed(5),
                  } as CSSProperties
                }
              />
            ) : null}
          </div>
          <div className="stage-bar">
            <fieldset className="looks">
              <legend className="sr-only">Try a look</legend>
              {LOOKS.map((l) => (
                <label key={l.id} className="look">
                  <input
                    className="pick"
                    type="radio"
                    name="look"
                    checked={look.id === l.id}
                    onChange={() => pick(l)}
                  />
                  <span className="look-face">{l.title}</span>
                </label>
              ))}
            </fieldset>
            <div className="stage-actions">
              <button type="button" className="ghost" onClick={copy}>
                Copy picture
              </button>
              <a className="stage-edit" href={editHref}>
                Edit in the editor
              </a>
            </div>
          </div>
          <p className="stage-hint" aria-live="polite">
            {copied ?? note ?? "Click the code and type. The picture follows."}
          </p>
        </div>
      </section>

      <ReelStrip />

      <Landing />

      <section className="closing">
        <h2>Make your first picture</h2>
        <p>No account and nothing to install. Paste code and copy the picture.</p>
        <a className="cta" href={EDITOR_HREF}>
          Open the editor
        </a>
      </section>

      <Footer />
    </div>
  );
}
