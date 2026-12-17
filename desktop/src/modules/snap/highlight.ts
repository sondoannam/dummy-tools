import type { HighlighterCore, ThemedToken } from "shiki/core";

/**
 * Syntax colours come from Shiki. The highlighter starts empty and loads each theme and
 * grammar the first time it is asked for, so the screen ships only what is used.
 */

export const THEMES = [
  { id: "github-dark", title: "GitHub Dark", load: () => import("shiki/themes/github-dark.mjs") },
  {
    id: "github-light",
    title: "GitHub Light",
    load: () => import("shiki/themes/github-light.mjs"),
  },
  { id: "nord", title: "Nord", load: () => import("shiki/themes/nord.mjs") },
  { id: "dracula", title: "Dracula", load: () => import("shiki/themes/dracula.mjs") },
  {
    id: "one-dark-pro",
    title: "One Dark Pro",
    load: () => import("shiki/themes/one-dark-pro.mjs"),
  },
  { id: "tokyo-night", title: "Tokyo Night", load: () => import("shiki/themes/tokyo-night.mjs") },
  {
    id: "catppuccin-mocha",
    title: "Catppuccin Mocha",
    load: () => import("shiki/themes/catppuccin-mocha.mjs"),
  },
  {
    id: "catppuccin-latte",
    title: "Catppuccin Latte",
    load: () => import("shiki/themes/catppuccin-latte.mjs"),
  },
  { id: "rose-pine", title: "Rosé Pine", load: () => import("shiki/themes/rose-pine.mjs") },
  {
    id: "everforest-dark",
    title: "Everforest",
    load: () => import("shiki/themes/everforest-dark.mjs"),
  },
  {
    id: "kanagawa-wave",
    title: "Kanagawa",
    load: () => import("shiki/themes/kanagawa-wave.mjs"),
  },
  {
    id: "vitesse-dark",
    title: "Vitesse Dark",
    load: () => import("shiki/themes/vitesse-dark.mjs"),
  },
  { id: "min-light", title: "Min Light", load: () => import("shiki/themes/min-light.mjs") },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

/** "tree" is ours: a folder tree from strucview, coloured without a grammar. */
export const LANGS = [
  { id: "auto", title: "Detect" },
  { id: "typescript", title: "TypeScript", load: () => import("shiki/langs/typescript.mjs") },
  { id: "tsx", title: "TSX", load: () => import("shiki/langs/tsx.mjs") },
  { id: "javascript", title: "JavaScript", load: () => import("shiki/langs/javascript.mjs") },
  { id: "json", title: "JSON", load: () => import("shiki/langs/json.mjs") },
  { id: "rust", title: "Rust", load: () => import("shiki/langs/rust.mjs") },
  { id: "python", title: "Python", load: () => import("shiki/langs/python.mjs") },
  { id: "go", title: "Go", load: () => import("shiki/langs/go.mjs") },
  { id: "shellscript", title: "Shell", load: () => import("shiki/langs/shellscript.mjs") },
  { id: "css", title: "CSS", load: () => import("shiki/langs/css.mjs") },
  { id: "html", title: "HTML", load: () => import("shiki/langs/html.mjs") },
  { id: "sql", title: "SQL", load: () => import("shiki/langs/sql.mjs") },
  { id: "yaml", title: "YAML", load: () => import("shiki/langs/yaml.mjs") },
  { id: "markdown", title: "Markdown", load: () => import("shiki/langs/markdown.mjs") },
  { id: "diff", title: "Diff", load: () => import("shiki/langs/diff.mjs") },
  { id: "tree", title: "Folder tree" },
  { id: "text", title: "Plain text" },
] as const;

export type LangId = (typeof LANGS)[number]["id"];
export type CodeLang = Exclude<LangId, "auto">;

let highlighter: Promise<HighlighterCore> | null = null;

function core(): Promise<HighlighterCore> {
  highlighter ??= Promise.all([import("shiki/core"), import("shiki/engine/javascript")]).then(
    ([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
      createHighlighterCore({ themes: [], langs: [], engine: createJavaScriptRegexEngine() }),
  );
  return highlighter;
}

export interface Highlighted {
  lines: ThemedToken[][];
  bg: string;
  fg: string;
  /** True when the theme is light, so the frame can pick its own greys. */
  light: boolean;
}

export async function highlight(
  code: string,
  lang: CodeLang,
  theme: ThemeId,
): Promise<Highlighted> {
  const h = await core();
  if (!h.getLoadedThemes().includes(theme)) {
    const entry = THEMES.find((t) => t.id === theme) ?? THEMES[0];
    await h.loadTheme(entry.load());
  }
  const grammar = LANGS.find((l) => l.id === lang);
  if (grammar && "load" in grammar && !h.getLoadedLanguages().includes(lang)) {
    await h.loadLanguage(grammar.load());
  }
  const shikiLang = lang === "tree" || lang === "text" ? "text" : lang;
  const result = h.codeToTokens(code.replace(/\t/g, "  "), { lang: shikiLang, theme });
  const bg = hex6(result.bg) ?? "#1e1e1e";
  const fg = hex6(result.fg) ?? "#d4d4d4";
  const lines = lang === "tree" ? treeTokens(code, fg) : result.tokens;
  return { lines, bg, fg, light: luminance(bg) > 0.5 };
}

/**
 * Branches dimmed, folders bold, files in the theme's own colour. A line is a folder when it
 * ends in "/" or the next line sits deeper under it.
 */
function treeTokens(code: string, fg: string): ThemedToken[][] {
  const dim = `${fg}80`;
  const rows = code.split("\n").map((line) => {
    const m = /^([\s│├└─┬┼|`\\-]*)(.*)$/u.exec(line);
    return { branch: m?.[1] ?? "", name: m?.[2] ?? line };
  });
  return rows.map(({ branch, name }, i) => {
    const next = rows[i + 1];
    const folder =
      name.endsWith("/") || (!!next && next.name !== "" && next.branch.length > branch.length);
    const tokens: ThemedToken[] = [];
    if (branch) tokens.push({ content: branch, color: dim, offset: 0 });
    if (name)
      tokens.push({ content: name, color: fg, offset: branch.length, fontStyle: folder ? 2 : 0 });
    return tokens;
  });
}

/** "#abc" and "#aabbccdd" as "#aabbcc", so alpha can be added later. */
function hex6(color: string | undefined): string | undefined {
  const m = /^#([0-9a-f]{3,8})$/i.exec(color ?? "");
  if (!m) return color;
  const h = m[1];
  if (h.length === 3 || h.length === 4) return `#${[...h.slice(0, 3)].map((c) => c + c).join("")}`;
  return `#${h.slice(0, 6)}`;
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})/i.exec(hex);
  if (!m) return 0;
  const n = Number.parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** A guess from the text alone, good enough to start; the picker corrects it. */
export function detectLang(code: string): CodeLang {
  const s = code.trim();
  if (!s) return "text";
  if (/^[│├└]/mu.test(s) && /[├└]──/u.test(s)) return "tree";
  if (/^(diff --git|@@ |[+-]{3} )/m.test(s)) return "diff";
  if (/^[{[]/.test(s)) {
    try {
      JSON.parse(s);
      return "json";
    } catch {
      /* not JSON */
    }
  }
  if (/^#!.*\b(ba|z)?sh\b/.test(s) || /^[ \t]*(\$ |npm |npx |git |cd |export [A-Z_]+=)/m.test(s))
    return "shellscript";
  if (/\bfn\s+\w+\s*\(|\blet\s+mut\b|\bimpl\b|\buse\s+\w+::/.test(s)) return "rust";
  if (
    /^[ \t]*(def|class)[ \t]+\w+.*:[ \t]*$|^[ \t]*(from[ \t]+\S+[ \t]+)?import[ \t]+\w+([ \t]+as[ \t]+\w+)?[ \t]*$/m.test(
      s,
    )
  )
    return "python";
  if (/^package\s+\w+|\bfunc\s+(\(\w+\s+\*?\w+\)\s*)?\w+\(/m.test(s)) return "go";
  if (/^[ \t]*(SELECT|INSERT|UPDATE|DELETE|CREATE[ \t]+TABLE|WITH)\b/im.test(s)) return "sql";
  if (/^<(!doctype|html|div|head|body)/i.test(s)) return "html";
  if (/^[\w-]+:\s*(\S.*)?$/m.test(s) && !/[;{}()]/.test(s)) return "yaml";
  if (/^#{1,6}[ \t]|^[ \t]*[-*][ \t]+\[[ x]\]/m.test(s) && !/[;{}]/.test(s)) return "markdown";
  if (/^[.#]?[\w-]+\s*\{[^}]*:[^}]*\}/m.test(s) && !/=>|function|const /.test(s)) return "css";
  const jsx = /<[A-Z]\w*[\s/>]|<\/\w+>|return\s*\(\s*</.test(s);
  const ts =
    /:\s*(string|number|boolean|void|unknown|Promise<)|\binterface\s+\w+|\btype\s+\w+\s*=|\bas\s+const\b|<\w+>\(/.test(
      s,
    );
  if (jsx) return "tsx";
  if (ts) return "typescript";
  if (/\b(const|let|function|=>|import|export)\b/.test(s)) return "javascript";
  return "text";
}
