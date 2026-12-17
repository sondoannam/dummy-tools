import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ invoke: vi.fn(async (_cmd: string, _args?: unknown) => {}) }));
vi.mock("@tauri-apps/api/core", () => core);
vi.mock("@tauri-apps/api/app", () => ({ setTheme: async () => {} }));

const platform = Object.getOwnPropertyDescriptor(Navigator.prototype, "platform");

beforeAll(() => {
  // The macOS app: glass is offered only there
  Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

afterAll(() => {
  delete (navigator as unknown as Record<string, unknown>).platform;
  if (platform) Object.defineProperty(Navigator.prototype, "platform", platform);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  localStorage.clear();
});

const shown = () => document.documentElement.dataset.glass === "on";
const lastGlass = () =>
  core.invoke.mock.calls.filter(([cmd]) => cmd === "set_glass").at(-1)?.[1] as
    | { on: boolean }
    | undefined;

describe("glass", () => {
  it("is on by default on macOS, off in High contrast and when switched off", async () => {
    const { applyTheme, glassAvailable, useUi } = await import("@/shell/store");
    expect(glassAvailable).toBe(true);

    applyTheme("dark");
    await vi.waitFor(() => expect(lastGlass()).toEqual({ on: true }));
    await vi.waitFor(() => expect(shown()).toBe(true));

    applyTheme("contrast");
    expect(shown()).toBe(false);
    await vi.waitFor(() => expect(lastGlass()).toEqual({ on: false }));

    applyTheme("paper");
    useUi.getState().setGlass(false);
    expect(shown()).toBe(false);
    expect(localStorage.getItem("dummie.glass")).toBe("off");
    await vi.waitFor(() => expect(lastGlass()).toEqual({ on: false }));

    useUi.getState().setGlass(true);
    await vi.waitFor(() => expect(shown()).toBe(true));
  });

  it("stays solid when the shell cannot put glass behind the window, and tries again later", async () => {
    const { applyTheme } = await import("@/shell/store");
    applyTheme("contrast");
    await vi.waitFor(() => expect(lastGlass()).toEqual({ on: false }));

    core.invoke.mockRejectedValueOnce(new Error("no glass here"));
    const before = core.invoke.mock.calls.length;
    applyTheme("dark");
    await vi.waitFor(() => expect(core.invoke.mock.calls.length).toBe(before + 1));
    await new Promise((r) => setTimeout(r, 0));
    expect(shown()).toBe(false);

    applyTheme("light");
    await vi.waitFor(() => expect(shown()).toBe(true));
  });
});
