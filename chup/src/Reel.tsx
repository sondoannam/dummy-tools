import { monoMeasurer } from "@snap/export";
import { type CodeLang, highlight, type ThemeId } from "@snap/highlight";
import { type Frame, renderSnap } from "@snap/render";
import { useEffect, useRef, useState } from "react";
import { creditFor } from "./brand";

interface Reel {
  id: string;
  code: string;
  lang: CodeLang;
  theme: ThemeId;
  background: string;
  frame: Frame;
  title: string;
}

const SIZE = { w: 960, h: 600 };

/** A strip of finished pictures in many looks, so the page shows what Chụp makes. */
const REELS: Reel[] = [
  {
    id: "py",
    code: `def chunks(items, size):
    """Yield successive slices of items."""
    for start in range(0, len(items), size):
        yield items[start:start + size]`,
    lang: "python",
    theme: "one-dark-pro",
    background: "glacier",
    frame: "mac",
    title: "chunks.py",
  },
  {
    id: "go",
    code: `func worker(jobs <-chan Job, out chan<- Result) {
	for job := range jobs {
		out <- job.Run()
	}
}`,
    lang: "go",
    theme: "github-dark",
    background: "terraces",
    frame: "mac",
    title: "worker.go",
  },
  {
    id: "tree",
    code: `chup/
├── src/
│   ├── App.tsx
│   ├── Editor.tsx
│   └── share.ts
├── test/
└── wrangler.jsonc`,
    lang: "tree",
    theme: "min-light",
    background: "paper",
    frame: "windows",
    title: "Project",
  },
  {
    id: "rs",
    code: `impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.lock.release();
    }
}`,
    lang: "rust",
    theme: "rose-pine",
    background: "synthwave",
    frame: "mac",
    title: "guard.rs",
  },
  {
    id: "diff",
    code: `-const retries = 3;
+const retries = Number(process.env.RETRIES ?? 3);
 export async function send(job: Job) {
-  return post(job);
+  return withRetry(() => post(job), retries);
 }`,
    lang: "diff",
    theme: "github-dark",
    background: "ink",
    frame: "mac",
    title: "send.ts",
  },
  {
    id: "css",
    code: `.card {
  container-type: inline-size;
  padding: clamp(16px, 4cqi, 32px);
  border-radius: 12px;
}`,
    lang: "css",
    theme: "tokyo-night",
    background: "lanterns",
    frame: "mac",
    title: "card.css",
  },
  {
    id: "sql",
    code: `SELECT day, count(*) AS signups
FROM users
WHERE created_at > now() - interval '7 days'
GROUP BY day
ORDER BY day;`,
    lang: "sql",
    theme: "github-light",
    background: "topo",
    frame: "none",
    title: "",
  },
  {
    id: "sh",
    code: `#!/usr/bin/env bash
set -euo pipefail
npm ci
npm run build
npx wrangler deploy`,
    lang: "shellscript",
    theme: "vitesse-dark",
    background: "dots",
    frame: "windows",
    title: "deploy.sh",
  },
  {
    id: "tsx",
    code: `export function Avatar({ user }: Props) {
  return (
    <img src={user.photo} alt="" width={32} />
  );
}`,
    lang: "tsx",
    theme: "catppuccin-latte",
    background: "candy",
    frame: "mac",
    title: "Avatar.tsx",
  },
  {
    id: "json",
    code: `{
  "name": "chup",
  "compatibility_date": "2026-12-19",
  "assets": { "directory": "./dist" }
}`,
    lang: "json",
    theme: "nord",
    background: "blueprint",
    frame: "mac",
    title: "wrangler.jsonc",
  },
  {
    id: "peaks",
    code: `async def fetch_all(urls):
    async with aiohttp.ClientSession() as s:
        return await asyncio.gather(
            *(s.get(u) for u in urls)
        )`,
    lang: "python",
    theme: "kanagawa-wave",
    background: "peaks",
    frame: "mac",
    title: "fetch.py",
  },
  {
    id: "ts",
    code: `type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object
    ? DeepPartial<T[K]>
    : T[K];
};`,
    lang: "typescript",
    theme: "dracula",
    background: "nebula",
    frame: "mac",
    title: "types.ts",
  },
];

/** Draws the pictures one by one, once the strip comes near the screen. */
function useReels(near: boolean): Record<string, string> {
  const [svgs, setSvgs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!near) return;
    let live = true;
    (async () => {
      const measure = await monoMeasurer(30);
      for (const r of REELS) {
        const hl = await highlight(r.code, r.lang, r.theme);
        const out = renderSnap(
          hl,
          {
            background: r.background,
            frame: r.frame,
            padding: 48,
            fontSize: 30,
            lineNumbers: false,
            title: r.title,
            shadow: true,
            photoBlur: 0,
            photoDim: 0,
            size: SIZE,
          },
          measure,
          { uid: `reel-${r.id}`, credit: creditFor(r.background) },
        );
        if (!live) return;
        setSvgs((s) => ({ ...s, [r.id]: out.svg }));
      }
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [near]);
  return svgs;
}

export function ReelStrip() {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const svgs = useReels(near);

  // The strip runs twice in a row, so it can loop without a jump.
  const cards = (copy: number) =>
    REELS.map((r) => (
      <div
        key={`${copy}-${r.id}`}
        className="reel-card"
        aria-hidden={copy > 0 ? true : undefined}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: renderSnap builds this SVG from our own sample code and escapes all text.
        dangerouslySetInnerHTML={{ __html: svgs[r.id] ?? "" }}
      />
    ));

  return (
    <section ref={ref} className="reel" aria-label="Pictures made with Chụp">
      <div className="reel-track">
        {cards(0)}
        {cards(1)}
      </div>
    </section>
  );
}
