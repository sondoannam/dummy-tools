import { afterEach, describe, expect, it, vi } from "vitest";

const { translate } = vi.hoisted(() => ({
  translate: vi.fn(async (_text: string, _opts: unknown) => ({ text: "xin chào" })),
}));
vi.mock("@vitalets/google-translate-api", () => ({ translate }));

import { translateText } from "../src/translate";

afterEach(() => {
  delete process.env.DEBUG;
  vi.restoreAllMocks();
  translate.mockImplementation(async () => ({ text: "xin chào" }));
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

  it("passes the languages to the API", async () => {
    await translateText("hello", "fr", "ja");
    expect(translate).toHaveBeenLastCalledWith("hello", { from: "fr", to: "ja" });
  });

  it("adds a hint when Google rate-limits the request", async () => {
    translate.mockRejectedValueOnce(new Error("Too Many Requests"));
    await expect(translateText("hello")).rejects.toThrow(/rate-limiting/);
  });

  it("reports other failures without the rate-limit hint", async () => {
    translate.mockRejectedValueOnce(new Error("getaddrinfo ENOTFOUND"));
    await expect(translateText("hello")).rejects.toThrow(
      /^Translation failed: getaddrinfo ENOTFOUND$/,
    );
  });
});
