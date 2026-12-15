import { useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/shell/ui";
import { TrayPopover } from "./TrayPopover";

/** Browser preview only: the popover as it opens under the menu bar icon. */
export function MenuBarPreview() {
  const navigate = useNavigate();
  return (
    <div>
      <PageHeader
        title="Menu bar"
        detail="In the app this opens from an icon in the menu bar (the tray on Windows and Linux), so you can check your limits without opening the window."
      />
      <div className="px-6 py-5">
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="flex h-7 items-center justify-end gap-4 bg-raised px-4 text-[12px] text-ink-2">
            <span>Wi‑Fi</span>
            <span
              className="rounded bg-press px-1.5 font-semibold text-ink"
              role="img"
              aria-label="dummie icon, open"
            >
              ◐ 92%
            </span>
            <span>
              {new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
            </span>
          </div>
          <div className="flex justify-end bg-sidebar p-4 pr-10">
            <TrayPopover onOpenApp={() => void navigate({ to: "/" })} />
          </div>
        </div>
        <p className="mt-3 max-w-[70ch] text-ink-3">
          The icon shows the highest 5-hour usage among your profiles, so a glance tells you whether
          one is about to run out.
        </p>
      </div>
    </div>
  );
}
