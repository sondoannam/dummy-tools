import { APP_ICONS } from "@/lib/appIcon";
import { useUi } from "./store";

/** Three looks for the app icon, shown as the icons themselves. */
export function AppIconPicker({ name = "app-icon" }: { name?: string }) {
  const appIcon = useUi((s) => s.appIcon);
  const setAppIcon = useUi((s) => s.setAppIcon);
  return (
    <div role="radiogroup" aria-label="App icon" className="flex flex-wrap gap-3">
      {APP_ICONS.map((icon) => {
        const on = appIcon === icon.id;
        return (
          <label
            key={icon.id}
            className={`flex w-28 cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ink)] ${
              on ? "border-ink bg-raised" : "border-line hover:bg-hover"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={icon.id}
              checked={on}
              onChange={() => setAppIcon(icon.id)}
              className="sr-only"
            />
            <img src={icon.src} alt="" width={64} height={64} className="size-16" />
            <span className={`text-[13px] leading-tight ${on ? "font-semibold" : ""}`}>
              {icon.name}
            </span>
          </label>
        );
      })}
    </div>
  );
}
