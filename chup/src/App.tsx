import { BACKGROUNDS, thumbnail } from "@snap/backgrounds";
import { copyPng, download, embeddedFontCss, monoMeasurer, toPng } from "@snap/export";
import { type CodeLang, detectLang, highlight, LANGS, THEMES } from "@snap/highlight";
import { type Frame, type Rendered, renderSnap } from "@snap/render";
import { tidy } from "@snap/text";
import {
  type DragEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { creditFor } from "./brand";
import { DUMMIE, REPO, SUPPORT } from "./config";
import { fetchGithubFile, GithubError, type GithubFile, pageUrl, parseGithubLink } from "./github";
import { SAMPLE } from "./sample";
import { decodeShot, encodeShot, FIRST, MAX_LINK, type Shot, SIZES } from "./share";

interface Source {
  file: GithubFile;
  cut: number;
}

const FRAMES: { id: Frame; title: string }[] = [
  { id: "mac", title: "macOS" },
  { id: "windows", title: "Windows" },
  { id: "none", title: "None" },
];

function editable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

export function App() {
  const [shot, setShot] = useState<Shot>({ ...FIRST, code: SAMPLE });
  const [source, setSource] = useState<Source | null>(null);
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  const [dropping, setDropping] = useState(false);
  const thanked = useRef(false);

  const set = useCallback((patch: Partial<Shot>) => setShot((s) => ({ ...s, ...patch })), []);
  const say = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 3200);
  }, []);

  const detected = useMemo(() => detectLang(shot.code), [shot.code]);
  const lang: CodeLang = shot.lang === "auto" ? detected : shot.lang;
  const size = SIZES.find((s) => s.id === shot.size)?.size ?? null;

  const openGithub = useCallback(
    async (file: GithubFile) => {
      setLoading(true);
      setProblem(null);
      try {
        const got = await fetchGithubFile(file);
        set({ code: got.code, lang: got.lang ?? "auto", title: got.name });
        setSource({ file, cut: got.cut });
        setLink("");
      } catch (error) {
        setProblem(error instanceof GithubError ? error.message : "Could not open that link.");
      } finally {
        setLoading(false);
      }
    },
    [set],
  );

  // A share link (#s=…) or a GitHub path in the address opens straight away.
  useEffect(() => {
    const { pathname, hash } = window.location;
    if (hash.startsWith("#s=")) {
      decodeShot(hash).then((got) => {
        if (got) setShot(got);
        else setProblem("That share link is damaged, so Chụp opened the sample instead.");
      });
      return;
    }
    if (pathname.length > 1) {
      const file = parseGithubLink(pathname + hash);
      if (file) openGithub(file);
      else setProblem("That address is not a GitHub file. Paste a link to one below.");
    }
  }, [openGithub]);

  const takeText = useCallback(
    (text: string) => {
      const file = parseGithubLink(text);
      if (file) {
        openGithub(file);
        return;
      }
      set({ code: tidy(text), lang: "auto" });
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
      return renderSnap(
        hl,
        {
          background: shot.background,
          frame: shot.frame,
          padding: shot.padding,
          fontSize: shot.fontSize,
          lineNumbers: shot.lineNumbers,
          title: shot.title,
          shadow: shot.shadow,
          photoBlur: 0,
          photoDim: 0,
          size,
        },
        measure,
        { uid, fontCss, credit: shot.credit ? creditFor(shot.background) : null },
      );
    },
    [shot, lang, size],
  );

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
  const png = async () => {
    const r = await draw(true, "chup");
    return toPng(r.svg, r.width, r.height, 2);
  };
  const thank = (done: string) => {
    if (thanked.current) say(done);
    else {
      thanked.current = true;
      say(`${done} Chụp is free; if it helps you, the Support menu keeps it going.`);
    }
  };

  const copyImage = async () => {
    setFlash((n) => n + 1);
    if (await copyPng(png())) thank("Copied the picture.");
    else say("This browser cannot copy pictures. Use Save PNG instead.");
  };
  const savePng = async () => {
    download(await png(), name("png"));
    thank("Saved the PNG.");
  };
  const saveSvg = async () => {
    const r = await draw(true, "chup");
    download(new Blob([r.svg], { type: "image/svg+xml" }), name("svg"));
    thank("Saved the SVG.");
  };
  const copyLink = async () => {
    const hash = await encodeShot(shot);
    const url = `${window.location.origin}/${hash}`;
    if (url.length > MAX_LINK) {
      say("This code is too long for a link. Share the picture instead.");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      window.history.replaceState(null, "", `/${hash}`);
      say("Copied a link that opens this picture.");
    } catch {
      say("This browser did not allow copying the link.");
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

  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    const file = parseGithubLink(link);
    if (file) openGithub(file);
    else
      setProblem(
        "That is not a link to a file on GitHub. Open the file on GitHub and copy the address.",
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
          say("Drop a code file, not an image or a large file.");
          return;
        }
        const text = await file.text();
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

  return (
    <div className="page" {...drop}>
      {dropping ? (
        <div className="dropzone">Drop code or a code file to take its picture</div>
      ) : null}
      <header className="top">
        <a className="brand" href="/" aria-label="Chụp, home">
          <img
            className="brand-mark"
            src={`${import.meta.env.BASE_URL}brand/chup-wordmark-light.svg`}
            alt=""
            width={61}
            height={30}
          />
        </a>
        <nav className="top-links" aria-label="About Chụp">
          <a className="top-link" href={REPO} target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
          <button type="button" className="support-button" popoverTarget="support">
            Support Chụp
          </button>
          <div id="support" popover="auto" className="pop support">
            <p>
              Chụp is free and stays free. If it saved you some time, you can buy its maker a
              coffee.
            </p>
            <ul>
              {SUPPORT.githubSponsors ? (
                <li>
                  <a href={SUPPORT.githubSponsors} target="_blank" rel="noreferrer">
                    GitHub Sponsors
                  </a>
                </li>
              ) : null}
              {SUPPORT.kofi ? (
                <li>
                  <a href={SUPPORT.kofi} target="_blank" rel="noreferrer">
                    Ko-fi
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        </nav>
      </header>

      <section className="lead">
        <h1>Turn code into a picture worth posting.</h1>
        <form className="linkbar" onSubmit={submitLink}>
          <label htmlFor="link" className="sr-only">
            GitHub file link
          </label>
          <input
            id="link"
            className="linkbar-field"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Paste a GitHub file link, like github.com/you/repo/blob/main/app.ts#L4-L20"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" disabled={loading || !link.trim()}>
            {loading ? "Opening…" : "Open"}
          </button>
        </form>
        <p className="hint">
          Or paste code anywhere on this page. Your code stays in your browser.
        </p>
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
      </section>

      <main className="work">
        <section className="editor" aria-label="Code">
          <div className="editor-head">
            <label htmlFor="lang">Language</label>
            <select
              id="lang"
              value={shot.lang}
              onChange={(e) => set({ lang: e.target.value as Shot["lang"] })}
            >
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id === "auto"
                    ? `Detect (${LANGS.find((x) => x.id === detected)?.title ?? detected})`
                    : l.title}
                </option>
              ))}
            </select>
          </div>
          <textarea
            aria-label="Code to picture"
            value={shot.code}
            spellCheck={false}
            onChange={(e) => {
              set({ code: e.target.value });
              setSource(null);
            }}
          />
          <div className="editor-foot">
            <label className="field">
              <span>Window title</span>
              <input
                value={shot.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="app.ts"
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={shot.lineNumbers}
                onChange={(e) => set({ lineNumbers: e.target.checked })}
              />
              Line numbers
            </label>
          </div>
        </section>

        <section className="stage" aria-label="Picture">
          <div className="print-wrap">
            <div
              key={flash}
              className={`print ${shot.background === "none" ? "checker" : ""} ${flash ? "flash" : ""}`}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG and escapes every piece of text it draws.
              dangerouslySetInnerHTML={{ __html: rendered?.svg ?? "" }}
            />
          </div>
          {source ? (
            <p className="source">
              From{" "}
              <a href={pageUrl(source.file)} target="_blank" rel="noreferrer">
                {source.file.owner}/{source.file.repo}
              </a>
              {source.file.lines
                ? `, lines ${source.file.lines[0]} to ${source.file.lines[1]}`
                : source.cut
                  ? `, the first ${shot.code.split("\n").length} lines. Add #L10-L40 to the link to pick others.`
                  : ""}
            </p>
          ) : null}
          {rendered?.hidden ? (
            <p className="source">
              {rendered.hidden} lines do not fit this size. Pick Fit the code to show them all.
            </p>
          ) : null}

          <div className="dock">
            <div className="dock-row">
              <label className="field">
                <span>Theme</span>
                <select
                  value={shot.theme}
                  onChange={(e) => set({ theme: e.target.value as Shot["theme"] })}
                >
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Size</span>
                <select value={shot.size} onChange={(e) => set({ size: e.target.value })}>
                  {SIZES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="segment">
                <legend>Window</legend>
                {FRAMES.map((f) => (
                  <label key={f.id}>
                    <input
                      className="pick"
                      type="radio"
                      name="frame"
                      checked={shot.frame === f.id}
                      onChange={() => set({ frame: f.id })}
                    />
                    <span>{f.title}</span>
                  </label>
                ))}
              </fieldset>
              <button type="button" className="ghost" popoverTarget="more">
                More
              </button>
              <div id="more" popover="auto" className="pop more">
                <label className="field">
                  <span>Text size {shot.fontSize}px</span>
                  <input
                    type="range"
                    min={11}
                    max={28}
                    value={shot.fontSize}
                    onChange={(e) => set({ fontSize: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Space around {shot.padding}px</span>
                  <input
                    type="range"
                    min={0}
                    max={160}
                    step={4}
                    value={shot.padding}
                    onChange={(e) => set({ padding: Number(e.target.value) })}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={shot.shadow}
                    onChange={(e) => set({ shadow: e.target.checked })}
                  />
                  Shadow under the window
                </label>
                <label className="check quiet">
                  <input
                    type="checkbox"
                    checked={shot.credit}
                    onChange={(e) => set({ credit: e.target.checked })}
                  />
                  Small chụp mark in the corner
                </label>
              </div>
            </div>

            <fieldset className="swatches">
              <legend>Background</legend>
              {BACKGROUNDS.map((b) => (
                <label key={b.id} title={b.title} className={b.kind === "none" ? "checker" : ""}>
                  <input
                    className="pick"
                    type="radio"
                    name="background"
                    checked={shot.background === b.id}
                    onChange={() => set({ background: b.id, padding: shot.padding || 64 })}
                  />
                  <img src={thumbnail(b.id)} alt={b.title} width={48} height={30} />
                </label>
              ))}
            </fieldset>

            <div className="actions">
              <button type="button" className="ghost" onClick={copyLink}>
                Copy link
              </button>
              <button type="button" className="ghost" onClick={saveSvg}>
                Save SVG
              </button>
              <button type="button" className="ghost" onClick={savePng}>
                Save PNG
              </button>
              <button
                type="button"
                className="shutter"
                onClick={copyImage}
                aria-keyshortcuts="Control+Shift+C Meta+Shift+C"
              >
                <span className="shutter-dot" aria-hidden="true" />
                Copy picture
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="foot">
        <p>
          <span lang="vi">Chụp</span> is Vietnamese for taking a photo. A free tool from{" "}
          <a href={DUMMIE} target="_blank" rel="noreferrer">
            Dummie
          </a>
          , made in Vietnam.
        </p>
      </footer>

      <div className="toast" role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
