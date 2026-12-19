import { describe, expect, it } from "vitest";
import {
  fetchGithubFile,
  GithubError,
  langFromName,
  linesFromHash,
  MAX_LINES,
  pageUrl,
  parseGithubLink,
  rawUrl,
} from "../src/github";

describe("parseGithubLink", () => {
  it("reads a page link with a line range", () => {
    const f = parseGithubLink(
      "https://github.com/sondoannam/dummy-tools/blob/main/src/cli.ts#L3-L9",
    );
    if (!f) throw new Error("not parsed");
    expect(f).toEqual({
      owner: "sondoannam",
      repo: "dummy-tools",
      rest: "main/src/cli.ts",
      lines: [3, 9],
    });
    expect(rawUrl(f)).toBe(
      "https://raw.githubusercontent.com/sondoannam/dummy-tools/main/src/cli.ts",
    );
    expect(pageUrl(f)).toBe("https://github.com/sondoannam/dummy-tools/blob/main/src/cli.ts#L3-L9");
  });

  it("reads links without a scheme, raw links and this site's own path", () => {
    expect(parseGithubLink("github.com/a/b/blob/dev/x.py")?.rest).toBe("dev/x.py");
    expect(parseGithubLink("https://raw.githubusercontent.com/a/b/v1.2/lib/x.go")?.rest).toBe(
      "v1.2/lib/x.go",
    );
    expect(parseGithubLink("/a/b/blob/feature/x/y.rs#L4")).toMatchObject({
      rest: "feature/x/y.rs",
      lines: [4, 4],
    });
    expect(parseGithubLink("/github.com/a/b/blob/main/y.rs")?.owner).toBe("a");
  });

  it("refuses what is not a file link", () => {
    for (const bad of [
      "",
      "const a = 1",
      "https://gitlab.com/a/b/blob/main/x.ts",
      "https://github.com/a/b",
      "https://github.com/a/b/tree/main/src",
      "https://github.com/a/b/blob/main",
      "/a/b/blob/main/../../etc",
      "/a/b/blob/main/%E0%A4%A",
      "/a b/c/blob/main/x.ts",
    ]) {
      expect(parseGithubLink(bad), bad).toBeNull();
    }
  });
});

describe("line ranges", () => {
  it("refuses encoded path steps that would point somewhere else", () => {
    expect(parseGithubLink("github.com/a/b/blob/main/%2e%2e%2fother/x.ts")).toBeNull();
    expect(parseGithubLink("github.com/a/b/blob/main/x%2F..%2F..%2Fz/y.ts")).toBeNull();
    expect(parseGithubLink("github.com/a/b/blob/main/a%5C..%5Cb.ts")).toBeNull();
    expect(parseGithubLink("github.com/a/b/blob/main/%2e%2e/x.ts")).toBeNull();
  });

  it("reads GitHub's own forms", () => {
    expect(linesFromHash("#L7")).toEqual([7, 7]);
    expect(linesFromHash("#L20-L10")).toEqual([10, 20]);
    expect(linesFromHash("#L3C2-L5C9")).toEqual([3, 5]);
    expect(linesFromHash("#s=abc")).toBeNull();
    expect(linesFromHash("#L0")).toBeNull();
  });
});

describe("langFromName", () => {
  it("knows common extensions and leaves the rest to the text", () => {
    expect(langFromName("app.tsx")).toBe("tsx");
    expect(langFromName("main.RS")).toBe("rust");
    expect(langFromName("Makefile")).toBeNull();
    expect(langFromName(".env")).toBeNull();
    expect(langFromName("x.constructor")).toBeNull();
    expect(langFromName("x.__proto__")).toBeNull();
  });
});

describe("fetchGithubFile", () => {
  const file = (lines: [number, number] | null = null) => ({
    owner: "a",
    repo: "b",
    rest: "main/x.ts",
    lines,
  });
  const answer =
    (body: string, status = 200) =>
    async () =>
      new Response(body, { status });

  it("keeps the asked-for lines", async () => {
    const got = await fetchGithubFile(file([2, 3]), answer("one\ntwo\nthree\nfour\n"));
    expect(got).toEqual({ code: "two\nthree", name: "x.ts", lang: "typescript", cut: 0 });
  });

  it("cuts a long file without a range", async () => {
    const body = Array.from({ length: MAX_LINES + 5 }, (_, i) => `line ${i}`).join("\n");
    const got = await fetchGithubFile(file(), answer(body));
    expect(got.cut).toBe(5);
    expect(got.code.split("\n")).toHaveLength(MAX_LINES);
  });

  it("explains a missing file, a range past the end and binary files", async () => {
    await expect(fetchGithubFile(file(), answer("", 404))).rejects.toThrow(/public/);
    await expect(fetchGithubFile(file([9, 9]), answer("a\nb"))).rejects.toThrow(/2 lines/);
    await expect(fetchGithubFile(file(), answer("a\u0000b"))).rejects.toBeInstanceOf(GithubError);
    const offline = async () => {
      throw new TypeError("network");
    };
    await expect(fetchGithubFile(file(), offline)).rejects.toThrow(/reach GitHub/);
  });

  it("counts the size in bytes, not characters", async () => {
    // 100,000 characters but 300,000 bytes, with no size given up front.
    await expect(fetchGithubFile(file(), answer("界".repeat(100_000)))).rejects.toThrow(/256 KB/);
    const got = await fetchGithubFile(file(), answer("界".repeat(1000)));
    expect(got.code).toHaveLength(1000);
  });
});
