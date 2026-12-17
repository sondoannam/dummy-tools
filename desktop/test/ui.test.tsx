import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/shell/ui";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("buttons", () => {
  it("say they are busy and take no press while busy", () => {
    const press = vi.fn();
    render(
      <Button busy onClick={press}>
        Apply
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Apply" });
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(press).not.toHaveBeenCalled();
  });

  it("stay busy until an async action ends, and ignore a second press", async () => {
    vi.useFakeTimers();
    let finish = () => {};
    const press = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<Button onClick={press}>Open</Button>);
    const button = screen.getByRole("button", { name: "Open" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(press).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(button.getAttribute("aria-busy")).toBe("true");
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(button.getAttribute("aria-busy")).toBeNull();
    fireEvent.click(button);
    expect(press).toHaveBeenCalledTimes(2);
  });

  it("do not flash a spinner for a quick action", async () => {
    render(<Button onClick={async () => {}}>Copy</Button>);
    const button = screen.getByRole("button", { name: "Copy" });
    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });
    expect(button.getAttribute("aria-busy")).toBeNull();
  });
});
