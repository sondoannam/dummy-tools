import { describe, expect, it } from "vitest";
import { BACKGROUNDS } from "@/modules/snap/backgrounds";
import { detectLang, highlight } from "@/modules/snap/highlight";
import { renderSnap, type SnapLook, wrap } from "@/modules/snap/render";
import { tidy } from "@/modules/snap/text";

const look: SnapLook = {
  background: "ridge",
  frame: "mac",
  padding: 64,
  fontSize: 15,
  lineNumbers: true,
  title: "a<b>.ts",
  shadow: true,
  size: null,
  photoBlur: 0,
  photoDim: 0,
};
const measure = (t: string) => t.length * 9;

describe("snap", () => {
  it("guesses common languages", () => {
    expect(detectLang('const a: string = "x";')).toBe("typescript");
    expect(detectLang("fn main() {\n  let mut x = 1;\n}")).toBe("rust");
    expect(detectLang("def go():\n    return 1")).toBe("python");
    expect(detectLang('{"a": 1}')).toBe("json");
    expect(detectLang("dummy-tools\n├── src\n│   └── cli.ts\n└── README.md")).toBe("tree");
    expect(detectLang("return (<div>hi</div>)")).toBe("tsx");
    expect(detectLang("just words")).toBe("text");
  });

  it("draws code as escaped SVG with a frame, numbers and a background", async () => {
    const code = await highlight('if (a < b) {\n  say("hi");\n}\n\n', "typescript", "nord");
    const r = renderSnap(code, look, measure);
    expect(r.svg.startsWith("<svg")).toBe(true);
    expect(r.svg).toContain("&lt;");
    expect(r.svg).not.toContain("a<b>");
    expect(r.svg).toContain("a&lt;b&gt;.ts");
    expect(r.svg).toContain("#ff5f57");
    expect(r.svg).toContain(">3</text>");
    expect(r.svg).not.toContain(">4</text>");
    expect(r.width).toBeGreaterThan(280 + 128 - 1);
  });

  it("leaves the background out with no padding", async () => {
    const code = await highlight("x", "text", "github-light");
    const r = renderSnap(code, { ...look, padding: 0, frame: "none" }, measure);
    expect(code.light).toBe(true);
    expect(r.svg).not.toContain("linearGradient");
  });

  it("marks folders in a tree", async () => {
    const code = await highlight("app\n├── src\n│   └── cli.ts\n└── README.md", "tree", "nord");
    const names = code.lines.map((l) => l.at(-1));
    expect(names.map((t) => t?.fontStyle)).toEqual([2, 2, 0, 0]);
  });

  it("draws every background", () => {
    for (const b of BACKGROUNDS) {
      const svg = b.draw(800, 500, "t");
      if (b.kind !== "none") expect(svg.length).toBeGreaterThan(20);
      expect(svg).not.toContain("NaN");
    }
  });

  it("wraps long lines at a space when it can", () => {
    const rows = wrap([{ content: "alpha beta gamma", color: "#fff", offset: 0 }], 11 * 9, measure);
    expect(rows.map((r) => r.map((t) => t.content).join(""))).toEqual(["alpha beta ", "gamma"]);
  });

  it("wraps at the right space when emoji come before it", () => {
    const text = "😀😀😀😀 aaa";
    const rows = wrap([{ content: text, color: "#fff", offset: 0 }], 99, measure);
    const lines = rows.map((r) => r.map((t) => t.content).join(""));
    expect(lines.join("")).toBe(text);
    expect(lines).toEqual(["😀😀😀😀 ", "aaa"]);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(99);
  });

  it("detects languages quickly on many blank lines", () => {
    const code = `hello\n${"\n".repeat(16000)}world`;
    const start = performance.now();
    expect(detectLang(code)).toBe("text");
    expect(performance.now() - start).toBeLessThan(250);
  });

  it("keeps a fixed size, wrapping and cutting what does not fit", async () => {
    const long = Array.from(
      { length: 80 },
      (_, i) => `const value${i} = "${"x".repeat(i * 3)}";`,
    ).join("\n");
    const code = await highlight(long, "typescript", "nord");
    const r = renderSnap(code, { ...look, size: { w: 1080, h: 1080 } }, measure);
    expect([r.width, r.height]).toEqual([1080, 1080]);
    expect(r.hidden).toBeGreaterThan(0);
    expect(r.svg).toContain("linearGradient");
  });

  it("tidies pasted code: shared indent and blank edges go, inner shape stays", () => {
    expect(tidy("\n\n    if (a) {\n      b();\n\n    }  \n\n")).toBe("if (a) {\n  b();\n\n}");
  });

  it("puts a photo behind the window, blurred and darkened", async () => {
    const code = await highlight("x", "text", "nord");
    const photo = { url: "data:image/jpeg;base64,AAAA", w: 10, h: 10, name: "p.jpg" };
    const r = renderSnap(
      code,
      { ...look, background: "photo", photoBlur: 8, photoDim: 0.3 },
      measure,
      { photo },
    );
    expect(r.svg).toContain('href="data:image/jpeg;base64,AAAA"');
    expect(r.svg).toContain("feGaussianBlur");
    expect(r.svg).toContain('opacity="0.30"');
  });

  it("puts a credit under the window only where the background leaves room", async () => {
    const code = await highlight("x", "text", "nord");
    const credit = { svg: '<g id="mark"/>', width: 40, height: 12 };
    expect(renderSnap(code, look, measure, { credit }).svg).toContain('<g id="mark"/>');
    expect(renderSnap(code, look, measure).svg).not.toContain('id="mark"');
    const tight = renderSnap(code, { ...look, padding: 10 }, measure, { credit });
    expect(tight.svg).not.toContain('id="mark"');
    const bare = renderSnap(code, { ...look, padding: 0 }, measure, { credit });
    expect(bare.svg).not.toContain('id="mark"');
  });

  it("keeps a fitted window within its width and wraps longer lines", async () => {
    const code = await highlight(`short\n${"word ".repeat(200)}`, "text", "nord");
    const free = renderSnap(code, look, measure);
    const capped = renderSnap(code, { ...look, maxWidth: 600 }, measure);
    expect(free.width).toBeGreaterThan(1000);
    expect(capped.width).toBeLessThanOrEqual(600 + look.padding * 2);
    expect(capped.height).toBeGreaterThan(free.height);
    const small = renderSnap(
      await highlight("x", "text", "nord"),
      { ...look, maxWidth: 600 },
      measure,
    );
    expect(small.width).toBe(renderSnap(await highlight("x", "text", "nord"), look, measure).width);
  });

  it("shortens a title that a width cap leaves no room for", async () => {
    const code = await highlight("x", "text", "nord");
    const title = "a-very-long-file-name-that-goes-on-and-on-and-on.ts";
    expect(renderSnap(code, { ...look, title }, measure).svg).toContain(title);
    const capped = renderSnap(code, { ...look, title, maxWidth: 300 }, measure).svg;
    expect(capped).not.toContain(title);
    expect(capped).toContain("…");
  });

  it("calls out marked lines with a band, or fades the others", async () => {
    const code = await highlight("a\nb\nc\nd", "text", "nord");
    const plain = renderSnap(code, look, measure).svg;
    const band = renderSnap(code, { ...look, marks: [2, 3] }, measure).svg;
    // One run of two marked lines: one band and one edge bar.
    expect(band.match(/width="3"/g)).toHaveLength(1);
    expect(band).not.toContain('opacity="0.32"');
    const focus = renderSnap(code, { ...look, marks: [2], markStyle: "focus" }, measure).svg;
    expect(focus.match(/<g opacity="0.32">/g)).toHaveLength(3);
    expect(plain).not.toContain('opacity="0.32"');
    expect(renderSnap(code, { ...look, marks: [] }, measure).svg).toBe(plain);
  });

  it("places each piece of a line as its own text when asked", async () => {
    const code = await highlight('let s = "ab";', "typescript", "github-dark");
    const split = (t: string) => (t.includes("ab") ? t.split(/(ab)/).filter(Boolean) : [t]);
    const { svg } = renderSnap(code, { ...look, lineNumbers: false }, measure, {
      fontFamily: "Server Mono",
      pieces: split,
    });
    expect(svg).toContain("font-family=\"'Server Mono', 'Atkinson Hyperlegible Mono'");
    const xs = [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" xml:space="preserve">/g)].map((m) =>
      Number(m[1]),
    );
    expect(xs.length).toBeGreaterThan(3);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(svg).toContain(">ab</tspan></text>");
  });
});
