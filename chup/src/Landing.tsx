import { monoMeasurer } from "@snap/export";
import { type CodeLang, highlight, type ThemeId } from "@snap/highlight";
import { type Frame, renderSnap } from "@snap/render";
import { useEffect, useState } from "react";
import { creditFor } from "./brand";
import { DUMMIE, REPO, SUPPORT } from "./config";

interface Example {
  id: string;
  caption: string;
  code: string;
  lang: CodeLang;
  theme: ThemeId;
  background: string;
  frame: Frame;
  title: string;
  size: { w: number; h: number };
  fontSize: number;
  marks: number[];
  markStyle: "highlight" | "focus";
}

const EXAMPLES: Example[] = [
  {
    id: "slide",
    caption: "A 16:9 slide, with the changed lines in focus",
    code: `pub fn retry<T, E>(mut job: impl FnMut() -> Result<T, E>, tries: u32) -> Result<T, E> {
    let mut wait = Duration::from_millis(100);
    for _ in 1..tries {
        match job() {
            Ok(value) => return Ok(value),
            Err(_) => {
                thread::sleep(wait);
                wait *= 2;
            }
        }
    }
    job()
}`,
    lang: "rust",
    theme: "kanagawa-wave",
    background: "night-sea",
    frame: "mac",
    title: "retry.rs",
    size: { w: 1600, h: 900 },
    fontSize: 28,
    marks: [7, 8],
    markStyle: "focus",
  },
  {
    id: "square",
    caption: "A square post for X, LinkedIn or Threads",
    code: `const cache = new Map<string, Promise<User>>();

export function getUser(id: string) {
  let pending = cache.get(id);
  if (!pending) {
    pending = fetch(\`/api/users/\${id}\`)
      .then((r) => r.json());
    cache.set(id, pending);
  }
  return pending;
}`,
    lang: "typescript",
    theme: "catppuccin-mocha",
    background: "dunes",
    frame: "mac",
    title: "users.ts",
    size: { w: 1080, h: 1080 },
    fontSize: 26,
    marks: [4, 5, 6, 7, 8, 9],
    markStyle: "highlight",
  },
  {
    id: "card",
    caption: "Opened from a GitHub link, as a link card",
    code: `SELECT author, count(*) AS commits
FROM commits
WHERE committed_at > now() - interval '30 days'
GROUP BY author
ORDER BY commits DESC
LIMIT 10;`,
    lang: "sql",
    theme: "github-light",
    background: "moss",
    frame: "windows",
    title: "top-authors.sql",
    size: { w: 1200, h: 630 },
    fontSize: 26,
    marks: [],
    markStyle: "highlight",
  },
];

function useExamples(): Record<string, string> {
  const [svgs, setSvgs] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    (async () => {
      for (const ex of EXAMPLES) {
        const hl = await highlight(ex.code, ex.lang, ex.theme);
        const measure = await monoMeasurer(ex.fontSize);
        const r = renderSnap(
          hl,
          {
            background: ex.background,
            frame: ex.frame,
            padding: 64,
            fontSize: ex.fontSize,
            lineNumbers: true,
            title: ex.title,
            shadow: true,
            photoBlur: 0,
            photoDim: 0,
            size: ex.size,
            marks: ex.marks,
            markStyle: ex.markStyle,
          },
          measure,
          { uid: `ex-${ex.id}`, credit: creditFor(ex.background) },
        );
        if (!live) return;
        setSvgs((s) => ({ ...s, [ex.id]: r.svg }));
      }
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return svgs;
}

const MCP_CONFIG = `{
  "mcpServers": {
    "chupcode": { "command": "npx", "args": ["-y", "chupcode", "mcp"] }
  }
}`;

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: "Is it really free?",
    a: "Yes. Every theme, background, size and export is free, with no account and no limit. Chụp is open source under the MIT License.",
  },
  {
    q: "Can I use the pictures anywhere?",
    a: "Yes. The pictures are yours, for talks, posts, docs or anything else.",
  },
  {
    q: "Can I remove the small mark in the corner?",
    a: "Yes. Turn off Chụp mark in the corner under Export. It stays off for the link you share too.",
  },
  {
    q: "Which files can I open from GitHub?",
    a: "Any text file in a public repository, up to 256 KB. Chụp shows the first 120 lines unless the link names a range, such as #L10-L40.",
  },
  {
    q: "Is there a desktop app?",
    a: "Chụp is the web version of Snap, part of the Dummie desktop app. The app adds your own photos as backgrounds and saved presets.",
  },
];

export function Landing() {
  const svgs = useExamples();
  const host = typeof window === "undefined" ? "chup" : window.location.host;
  const support = [
    SUPPORT.githubSponsors && { href: SUPPORT.githubSponsors, title: "Sponsor on GitHub" },
    SUPPORT.kofi && { href: SUPPORT.kofi, title: "Support on Ko-fi" },
  ].filter(Boolean) as { href: string; title: string }[];

  return (
    <div className="landing">
      <section className="band" aria-labelledby="sizes">
        <div className="band-text">
          <h2 id="sizes">Sized for where it goes</h2>
          <p className="band-lede">
            Pick a slide, a square post or a link card and Chụp lays the code out to fit. Long lines
            wrap, and marked lines stay in focus.
          </p>
        </div>
        <div className="gallery">
          {EXAMPLES.filter((ex) => ex.id !== "card").map((ex) => (
            <figure key={ex.id} className={`shot shot-${ex.id}`}>
              <div
                className="shot-frame"
                style={{ aspectRatio: `${ex.size.w} / ${ex.size.h}` }}
                // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG from our own sample code and escapes all text.
                dangerouslySetInnerHTML={{ __html: svgs[ex.id] ?? "" }}
              />
              <figcaption className="shot-caption">{ex.caption}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="band band-split" aria-labelledby="github">
        <div className="band-text">
          <h2 id="github">Straight from GitHub</h2>
          <p className="band-lede">
            Paste a link to a file in the box at the top. Or change the address of any file on
            GitHub: put {host} in place of github.com, and the picture opens with the file name as
            its title.
          </p>
        </div>
        <div className="github-demo">
          <div className="addr" role="img" aria-label={`github.com becomes ${host} in the address`}>
            <p className="addr-line">
              <span className="addr-host addr-old">github.com</span>
              /you/repo/blob/main/top-authors.sql
            </p>
            <p className="addr-line">
              <span className="addr-host">{host}</span>/you/repo/blob/main/top-authors.sql
            </p>
          </div>
          <figure className="shot">
            <div
              className="shot-frame"
              style={{ aspectRatio: "1200 / 630" }}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG from our own sample code and escapes all text.
              dangerouslySetInnerHTML={{ __html: svgs.card ?? "" }}
            />
            <figcaption className="shot-caption">{EXAMPLES[2].caption}</figcaption>
          </figure>
        </div>
      </section>

      <section className="band band-split" aria-labelledby="agents">
        <div className="band-text">
          <h2 id="agents">For your terminal and your agent</h2>
          <p className="band-lede">
            The same pictures come from the command line, and from any AI agent that speaks MCP. Ask
            it for a picture of the change it just made, for the pull request or the README.
          </p>
        </div>
        <div className="agent-demo">
          <div className="term">
            <p className="term-label">Terminal</p>
            <pre className="term-body">
              <code>
                <span className="term-dim">$ </span>npx chupcode src/retry.ts -b karsts -l 3-5
                {"\n"}
                <span className="term-dim">retry.png</span>
              </code>
            </pre>
          </div>
          <div className="term">
            <p className="term-label">Claude Code</p>
            <pre className="term-body">
              <code>
                <span className="term-dim">$ </span>claude mcp add chupcode -- npx -y chupcode mcp
              </code>
            </pre>
          </div>
          <div className="term">
            <p className="term-label">Cursor, Claude Desktop and other MCP clients</p>
            <pre className="term-body">
              <code>{MCP_CONFIG}</code>
            </pre>
          </div>
          <ul className="agent-tools">
            <li>
              <code>render_code</code> draws a snippet and can save it as PNG or SVG.
            </li>
            <li>
              <code>render_github_file</code> draws a file from a public repository.
            </li>
            <li>
              <code>list_styles</code> shows every theme, background and size.
            </li>
          </ul>
        </div>
      </section>

      <section className="band band-split" aria-labelledby="private">
        <div className="band-text">
          <h2 id="private">Your code stays with you</h2>
        </div>
        <dl className="facts">
          <div className="fact">
            <dt className="fact-term">Drawn in your browser</dt>
            <dd className="fact-text">
              Chụp has no server that sees your code. The picture is made on your device.
            </dd>
          </div>
          <div className="fact">
            <dt className="fact-term">Links carry the code</dt>
            <dd className="fact-text">
              A share link keeps the code after the # in the address, a part browsers never send to
              a server. Whoever opens it gets the same picture.
            </dd>
          </div>
          <div className="fact">
            <dt className="fact-term">Files load from GitHub</dt>
            <dd className="fact-text">A GitHub file goes from GitHub straight to your browser.</dd>
          </div>
        </dl>
      </section>

      <section className="band band-split" aria-labelledby="faq">
        <div className="band-text">
          <h2 id="faq">Questions</h2>
        </div>
        <div className="faq">
          {QUESTIONS.map((item) => (
            <details key={item.q} className="faq-item">
              <summary className="faq-q">{item.q}</summary>
              <p className="faq-answer">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="band band-split" aria-labelledby="support-title">
        <div className="band-text">
          <h2 id="support-title">Keep Chụp free</h2>
        </div>
        <div className="support-band">
          <p className="support-text">
            Chụp is free and open source, made by one developer. Sponsorship pays for the time to
            keep it working and to build what comes next.
          </p>
          <div className="support-links">
            {support.map((s) => (
              <a key={s.href} className="ghost" href={s.href} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            ))}
            <a className="ghost" href={REPO} target="_blank" rel="noreferrer">
              Star on GitHub
            </a>
            <a className="ghost" href={DUMMIE} target="_blank" rel="noreferrer">
              Get the desktop app
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
