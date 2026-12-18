import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETUP, useFocus } from "@/modules/focus/schulte/store";
import { makeRouter } from "@/router";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  useFocus.setState({ setup: { ...DEFAULT_SETUP, size: 3 }, results: [] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function show(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={makeRouter(path)} />
    </QueryClientProvider>,
  );
}

describe("Schulte table screens", () => {
  it("is in the sidebar under Focus", async () => {
    show("/focus/schulte");
    expect(await screen.findByRole("link", { name: /Schulte table/ })).toBeTruthy();
    expect(screen.getByText("Focus")).toBeTruthy();
  });

  it("plays a 3 × 3 table, counts a mistake and keeps the time", async () => {
    show("/focus/schulte");
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    const table = screen.getByRole("region", { name: "Table" });
    await within(table).findByRole("button", { name: "1" }, { timeout: 3000 });
    fireEvent.pointerDown(within(table).getByRole("button", { name: "2" }), { button: 0 });
    for (let n = 1; n <= 9; n++) {
      fireEvent.pointerDown(within(table).getByRole("button", { name: String(n) }), {
        button: 0,
      });
    }
    expect(await screen.findByRole("button", { name: "Again" })).toBeTruthy();
    expect(screen.getByText(/1 mistake\. Your first Classic 3 × 3/)).toBeTruthy();
    const [saved] = useFocus.getState().results;
    expect(saved).toMatchObject({ mode: "classic", size: 3, errors: 1 });
    expect(saved.splits).toHaveLength(9);
  });

  it("plays an easy table with help on the grid and keeps it apart", async () => {
    show("/focus/schulte");
    fireEvent.click(await screen.findByRole("button", { name: "Easy" }));
    expect(screen.getByText(/Times are kept apart from standard ones/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    const table = screen.getByRole("region", { name: "Table" });
    await within(table).findByRole("button", { name: "1" }, { timeout: 3000 });
    expect(within(table).getByText(/^Find/).textContent).toBe("Find 1");
    for (let n = 1; n <= 9; n++) {
      fireEvent.pointerDown(within(table).getByRole("button", { name: String(n) }), {
        button: 0,
      });
    }
    expect(await screen.findByText(/Your first Classic 3 × 3, easy/)).toBeTruthy();
    expect(useFocus.getState().results[0]).toMatchObject({ level: "easy", errors: 0 });
  });

  it("shows the history of a kind of table", async () => {
    useFocus.setState({
      results: [20000, 18000].map((durationMs, i) => ({
        id: `r${i}`,
        at: new Date().toISOString(),
        mode: "classic" as const,
        size: 3,
        seed: i,
        durationMs,
        errors: 0,
        splits: [],
        positions: [],
      })),
    });
    show("/focus/schulte/history");
    expect(await screen.findByText("Best 18.0 s, median of the last ten 19.0 s.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Classic 3 × 3" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear history" }));
    fireEvent.click(screen.getByRole("button", { name: "Press again to clear every table" }));
    expect(await screen.findByText("No tables yet")).toBeTruthy();
  });

  it("leaves a run alone when a dialog has already used Escape", async () => {
    show("/focus/schulte");
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    const table = screen.getByRole("region", { name: "Table" });
    await within(table).findByRole("button", { name: "1" }, { timeout: 3000 });
    const dialog = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener("keydown", dialog, true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(within(table).getByRole("button", { name: "1" })).toBeTruthy();
    document.removeEventListener("keydown", dialog, true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(await screen.findByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("keeps the clear confirmation timing apart from the copy feedback", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    useFocus.setState({
      results: [
        {
          id: "r0",
          at: new Date().toISOString(),
          mode: "classic",
          size: 3,
          seed: 0,
          durationMs: 20000,
          errors: 0,
          splits: [],
          positions: [],
        },
      ],
    });
    show("/focus/schulte/history");
    fireEvent.click(await screen.findByRole("button", { name: "Clear history" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy all as JSON" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
    expect(
      await screen.findByRole("button", { name: "Clear history" }, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy all as JSON" })).toBeTruthy();
  }, 10000);
});
