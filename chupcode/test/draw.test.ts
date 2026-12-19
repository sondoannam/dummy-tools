import { describe, expect, it } from "vitest";
import { draw, MAX_SIDE, measurer, pieces, toPng } from "../src/draw";
import { optionsFrom, parseLines } from "../src/options";
import { isGithubLink } from "../src/source";

describe("measurer", () => {
  it("gives each mono letter the same width and wide letters a full em", () => {
    const m = measurer(10);
    expect(m("abcd")).toBeCloseTo(4 * 6.32);
    expect(m("你好")).toBeCloseTo(20);
    expect(m("e\u0301")).toBeCloseTo(6.32);
  });
});

describe("pieces", () => {
  it("cuts where text moves between wide letters and the rest", () => {
    expect(pieces('"你好"; // ok')).toEqual(['"', "你好", '"; // ok']);
    expect(pieces("plain")).toEqual(["plain"]);
    expect(pieces("xin chào")).toEqual(["xin chào"]);
  });
});

describe("draw", () => {
  it("draws code with the shipped font's family and places wide pieces apart", async () => {
    const p = await draw('const a = "你好";', { background: "ink", lineNumbers: true });
    expect(p.svg).toContain("Atkinson Hyperlegible Mono ExtraLight");
    expect(p.svg.match(/<text /g)?.length).toBeGreaterThan(3);
    expect(p.shot.background).toBe("ink");
  });

  it("makes a PNG and keeps each side under the limit", async () => {
    const p = await draw("x = 1", { background: "dots" });
    const { png, scale } = toPng(p, 2);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(scale).toBe(2);
    const huge = { ...p, width: MAX_SIDE, height: 100 };
    expect(toPng(huge, 4).scale).toBe(1);
  });
});

describe("options", () => {
  it("reads lines and ranges", () => {
    expect(parseLines("3-5, 9")).toEqual([3, 4, 5, 9]);
    expect(parseLines([2, 4])).toEqual([2, 4]);
    expect(() => parseLines("5-3")).toThrow();
    expect(() => parseLines("a")).toThrow();
  });

  it("names the option it does not know", () => {
    expect(() => optionsFrom({ theme: "nope" })).toThrow(/theme "nope"/);
    expect(optionsFrom({ lines: "2", focus: true })).toEqual({ marks: [2], markStyle: "focus" });
  });
});

describe("isGithubLink", () => {
  it("tells links from paths", () => {
    expect(isGithubLink("https://github.com/a/b/blob/main/x.ts")).toBe(true);
    expect(isGithubLink("github.com/a/b/blob/main/x.ts")).toBe(true);
    expect(isGithubLink("src/github.com.ts")).toBe(false);
  });
});
