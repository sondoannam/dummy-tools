import { useNavigate } from "@tanstack/react-router";
import { Command } from "cmdk";
import { Monitor, Moon, Sun } from "lucide-react";
import { moduleGroups } from "@/modules";
import { THEMES, useUi } from "./store";

/** Every screen and every action of every module, a keystroke away. */
export function Palette() {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPaletteOpen);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const navigate = useNavigate();
  const go = (path: string) => void navigate({ to: path });
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const item =
    "flex h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 text-ink-2 data-[selected=true]:bg-hover data-[selected=true]:text-ink";
  const group =
    "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-3";

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Search screens and actions"
      overlayClassName="anim-overlay fixed inset-0 z-40 bg-black/25"
      contentClassName="anim-pop fixed top-[14vh] left-1/2 z-50 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-line-strong bg-pane shadow-[0_20px_50px_rgba(0,0,0,0.25)]"
    >
      <Command.Input
        placeholder="Go to a screen or run an action"
        className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] outline-none placeholder:text-ink-3"
      />
      <Command.List className="max-h-[50vh] overflow-y-auto p-1.5 scrollbar-thin">
        <Command.Empty className="px-3 py-6 text-center text-ink-3">Nothing matches</Command.Empty>
        {moduleGroups.map((m) => (
          <Command.Group key={m.title} heading={m.title} className={group}>
            {m.nav.map((n) => (
              <Command.Item
                key={n.path}
                value={`go ${n.title}`}
                onSelect={run(() => go(n.path))}
                className={item}
              >
                <n.icon size={16} aria-hidden />
                {n.title}
              </Command.Item>
            ))}
            {m.commands.map((c) => (
              <Command.Item
                key={c.id}
                value={c.title}
                keywords={c.keywords}
                onSelect={run(() => c.run({ go }))}
                className={item}
              >
                <span className="w-4" aria-hidden />
                {c.title}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
        <Command.Group heading="App" className={group}>
          <Command.Item value="Backups" onSelect={run(() => go("/backups"))} className={item}>
            <span className="w-4" aria-hidden />
            Backups
          </Command.Item>
          <Command.Item value="Settings" onSelect={run(() => go("/settings"))} className={item}>
            <span className="w-4" aria-hidden />
            Settings
          </Command.Item>
        </Command.Group>
        <Command.Group heading="Theme" className={group}>
          {THEMES.map((t) => {
            const Icon = t.mode === null ? Monitor : t.mode === "dark" ? Moon : Sun;
            const label = t.id === "system" ? "Follow the system theme" : `Use the ${t.name} theme`;
            return (
              <Command.Item
                key={t.id}
                value={label}
                onSelect={run(() => setTheme(t.id))}
                className={item}
              >
                <Icon size={16} aria-hidden />
                {label}
                {theme === t.id ? (
                  <span className="ml-auto text-[12px] text-ink-3">Current</span>
                ) : null}
              </Command.Item>
            );
          })}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
