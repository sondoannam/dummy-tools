import { monoMeasurer } from "@snap/export";
import { highlight, type ThemeId } from "@snap/highlight";
import { type Frame, renderSnap } from "@snap/render";
import { type FormEvent, useEffect, useState } from "react";
import { creditFor } from "./brand";
import { Footer, TopBar } from "./Chrome";
import { EDITOR_HREF, IN_PREVIEW, PENDING_KEY } from "./config";
import { parseGithubLink } from "./github";
import { Landing } from "./Landing";
import { encodeShot, FIRST } from "./share";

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

export function Home() {
  const [look, setLook] = useState(LOOKS[0]);
  const [svg, setSvg] = useState("");
  const [size, setSize] = useState({ w: 16, h: 10 });
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const hl = await highlight(DEMO_CODE, "typescript", look.theme);
      const measure = await monoMeasurer(18);
      const r = renderSnap(
        hl,
        {
          background: look.background,
          frame: look.frame,
          padding: 56,
          fontSize: 18,
          lineNumbers: true,
          title: look.frame === "none" ? "" : "debounce.ts",
          shadow: true,
          photoBlur: 0,
          photoDim: 0,
          size: null,
          marks: MARKS,
          markStyle: "highlight",
        },
        measure,
        { uid: "hero", credit: creditFor(look.background) },
      );
      if (!live) return;
      setSvg(r.svg);
      setSize({ w: r.width, h: r.height });
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [look]);

  // "Edit this picture" opens the editor with exactly this look and code.
  const [editHref, setEditHref] = useState(EDITOR_HREF);
  useEffect(() => {
    let live = true;
    encodeShot({
      ...FIRST,
      code: DEMO_CODE,
      lang: "typescript",
      theme: look.theme,
      background: look.background,
      frame: look.frame,
      padding: 56,
      fontSize: 18,
      lineNumbers: true,
      title: look.frame === "none" ? "" : "debounce.ts",
      marks: MARKS,
    })
      .then((hash) => {
        if (live) setEditHref(IN_PREVIEW ? hash : `${EDITOR_HREF}${hash}`);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [look]);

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

  return (
    <div className="page home">
      <TopBar editorLink />

      <section className="hero">
        <div className="hero-copy">
          <h1>Pictures of code, made to be shared.</h1>
          <p className="hero-lede">
            Paste code or a link to a file on GitHub, pick a look, mark the lines that matter and
            copy a sharp PNG. Free, open source, and your code never leaves the browser.
          </p>
          <div className="hero-actions">
            <a className="cta" href={EDITOR_HREF}>
              Open the editor
            </a>
            <a className="cta-quiet" href="#sizes">
              See examples
            </a>
          </div>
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
              placeholder="Or paste a link to a file on GitHub"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            <button type="submit" className="linkbar-go" disabled={!link.trim()}>
              Open
            </button>
          </form>
          {problem ? (
            <p className="hero-problem" role="alert">
              {problem}
            </p>
          ) : null}
        </div>

        <div className="hero-demo">
          <div
            className="hero-picture"
            style={{ aspectRatio: `${size.w} / ${size.h}` }}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG from our own sample code and escapes all text.
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <div className="hero-looks">
            <fieldset className="looks">
              <legend className="sr-only">Try a look</legend>
              {LOOKS.map((l) => (
                <label key={l.id} className="look">
                  <input
                    className="pick"
                    type="radio"
                    name="look"
                    checked={look.id === l.id}
                    onChange={() => setLook(l)}
                  />
                  <span className="look-face">{l.title}</span>
                </label>
              ))}
            </fieldset>
            <a className="hero-edit" href={editHref}>
              Edit this picture
            </a>
          </div>
        </div>
      </section>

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
