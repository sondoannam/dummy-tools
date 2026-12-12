import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@vitalets/google-translate-api", () => ({
  translate: vi.fn(async () => ({ text: "xin chào" })),
}));
vi.mock("puppeteer-core", () => ({ launch: vi.fn() }));

import { translateText } from "../src/translate";

afterEach(() => {
  delete process.env.DEBUG;
  vi.restoreAllMocks();
});

describe("translateText", () => {
  it("returns the API result", async () => {
    await expect(translateText("hello", "en", "vi")).resolves.toBe("xin chào");
  });

  it("honours DEBUG set after the module was imported (the -d flag)", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    process.env.DEBUG = "true";
    await translateText("hello");
    expect(log.mock.calls.some((c) => c[0] === "[DEBUG]")).toBe(true);
  });
});
