import { describe, expect, it } from "vitest";
import { clean, decodeShot, encodeShot, FIRST, unshareable } from "../src/share";

describe("share links", () => {
  it("carry the whole picture and come back the same", async () => {
    const shot = {
      ...FIRST,
      code: "const đẹp = 'chụp' // 📸\n".repeat(30),
      theme: "nord" as const,
      title: "app.ts",
      size: "1080x1080",
      marks: [2, 3, 9],
      markStyle: "focus" as const,
    };
    const hash = await encodeShot(shot);
    expect(hash.startsWith("#s=")).toBe(true);
    expect(hash.slice(3)).not.toMatch(/[+/=]/);
    expect(await decodeShot(hash)).toEqual(shot);
  });

  it("refuse a link that unpacks to far more than any picture holds", async () => {
    const bomb = await encodeShot({ ...FIRST, code: "a".repeat(3_000_000) });
    expect(bomb.length).toBeLessThan(16_000);
    expect(await decodeShot(bomb)).toBeNull();
  });

  it("say up front when a shot would not survive the trip", () => {
    expect(unshareable({ ...FIRST, code: "x" })).toBeNull();
    expect(unshareable({ ...FIRST, code: "x".repeat(200_001) })).toMatch(/too long/);
    expect(unshareable({ ...FIRST, title: "t".repeat(121) })).toMatch(/title/);
    // Each control character becomes six bytes of JSON, past what a link may unpack to.
    expect(unshareable({ ...FIRST, code: "\u0001".repeat(200_000) })).toMatch(/too long/);
  });

  it("open every shot that passes the check", async () => {
    const shot = { ...FIRST, code: "\u0001".repeat(150_000) };
    expect(unshareable(shot)).toBeNull();
    expect((await decodeShot(await encodeShot(shot)))?.code).toBe(shot.code);
  });

  it("ignore broken links", async () => {
    expect(await decodeShot("#s=not-really")).toBeNull();
    expect(await decodeShot("#L10")).toBeNull();
  });

  it("drop unknown values and clamp numbers", () => {
    const got = clean({
      theme: "no-such-theme",
      background: "<script>",
      padding: 9999,
      fontSize: "big",
      frame: "mac",
      extra: 1,
    });
    expect(got.theme).toBe(FIRST.theme);
    expect(got.background).toBe(FIRST.background);
    expect(got.padding).toBe(160);
    expect(got.fontSize).toBe(FIRST.fontSize);
    expect(got).not.toHaveProperty("extra");
    expect(clean({ marks: [3, 3, -1, 1.5, "2", 1] }).marks).toEqual([1, 3]);
    expect(clean({ marks: "1,2" }).marks).toEqual([]);
  });
});
