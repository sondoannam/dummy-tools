import { copyPng, download, embeddedFontCss, monoMeasurer, toPng } from "@snap/export";
import { type CodeLang, detectLang, type Highlighted, highlight, LANGS } from "@snap/highlight";
import { type Rendered, renderSnap } from "@snap/render";
import { tidy } from "@snap/text";
import {
  type CSSProperties,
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
import { Editor } from "./Editor";
import { fetchGithubFile, GithubError, type GithubFile, pageUrl, parseGithubLink } from "./github";
import { Inspector, type Scale } from "./Inspector";
import { Landing } from "./Landing";
import { SAMPLE } from "./sample";
import { decodeShot, encodeShot, FIRST, MAX_LINK, type Shot, SIZES } from "./share";

interface Source {
  file: GithubFile;
  cut: number;
}

function editable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function App() {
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
  const [dropping, setDropping] = useState(false);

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
        set({ code: got.code, lang: got.lang ?? "auto", title: got.name, marks: [] });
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
        else setProblem("This share link is damaged. The sample code is shown instead.");
      });
      return;
    }
    if (pathname.length > 1) {
      const file = parseGithubLink(pathname + hash);
      if (file) openGithub(file);
      else setProblem("This address is not a GitHub file. Paste a link to a file above.");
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
          marks: shot.marks,
          markStyle: shot.markStyle,
        },
        measure,
        { uid, fontCss, credit: shot.credit ? creditFor(shot.background) : null },
      );
    },
    [shot, lang, size],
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
  const png = async () => {
    const r = await draw(true, "chup");
    return toPng(r.svg, r.width, r.height, scale);
  };

  const copyImage = async () => {
    setFlash((n) => n + 1);
    if (await copyPng(png())) say("Copied the picture.");
    else say("This browser can't copy pictures. Save a PNG instead.");
  };
  const savePng = async () => {
    download(await png(), name("png"));
    say("Saved the PNG.");
  };
  const saveSvg = async () => {
    const r = await draw(true, "chup");
    download(new Blob([r.svg], { type: "image/svg+xml" }), name("svg"));
    say("Saved the SVG.");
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

  const langLabel = LANGS.find((x) => x.id === detected)?.title ?? detected;
  const shortcut = mac ? "⌘⇧C" : "Ctrl+Shift+C";
  const support = [
    SUPPORT.githubSponsors && { href: SUPPORT.githubSponsors, title: "GitHub Sponsors" },
    SUPPORT.kofi && { href: SUPPORT.kofi, title: "Ko-fi" },
  ].filter(Boolean) as { href: string; title: string }[];

  return (
    <div className="page" {...drop}>
      {dropping ? (
        <div className="dropzone">
          <p className="dropzone-text">Drop to make a picture of this code</p>
        </div>
      ) : null}

      <header className="top">
        <a className="brand" href="/" aria-label="Chụp home">
          <img
            className="brand-mark"
            src={`${import.meta.env.BASE_URL}brand/chup-wordmark-light.svg`}
            alt=""
            width={57}
            height={28}
          />
        </a>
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
        <nav className="top-links" aria-label="Chụp">
          <a className="top-link" href={REPO} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <button type="button" className="top-link support-button" popoverTarget="support">
            Support
          </button>
          <div id="support" popover="auto" className="pop">
            <p className="pop-text">
              Chụp is free and open source. Sponsorship pays for its upkeep.
            </p>
            {support.length > 0 ? (
              <ul>
                {support.map((s) => (
                  <li key={s.href}>
                    <a className="pop-link" href={s.href} target="_blank" rel="noreferrer">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </nav>
      </header>

      <div className="intro">
        <h1>Turn code into a picture.</h1>
        <p className="intro-text">
          Paste code, drop a file or open one from GitHub. It all happens in your browser.
        </p>
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
      </div>

      <main className="studio">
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
              set({ code });
              setSource(null);
            }}
            onMarks={(marks) => set({ marks })}
          />
        </section>

        <section className="canvas" aria-label="Picture">
          <div className="canvas-head">
            <span className="pane-meta">
              {rendered ? `${rendered.width} × ${rendered.height}` : ""}
            </span>
            <button
              type="button"
              className="shutter"
              onClick={copyImage}
              aria-keyshortcuts="Control+Shift+C Meta+Shift+C"
            >
              Copy picture
              <kbd>{shortcut}</kbd>
            </button>
          </div>
          <div className="canvas-body">
            <div
              key={flash}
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

      <Landing />

      <footer className="foot">
        <img
          className="foot-mark"
          src={`${import.meta.env.BASE_URL}brand/chup-wordmark-light.svg`}
          alt="Chụp"
          width={45}
          height={22}
        />
        <nav className="foot-nav" aria-label="Project">
          <a className="foot-link" href={REPO} target="_blank" rel="noreferrer">
            Source
          </a>
          <a
            className="foot-link"
            href={`${REPO}/blob/main/LICENSE`}
            target="_blank"
            rel="noreferrer"
          >
            MIT License
          </a>
          <a className="foot-link" href={DUMMIE} target="_blank" rel="noreferrer">
            Dummie desktop app
          </a>
        </nav>
      </footer>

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
