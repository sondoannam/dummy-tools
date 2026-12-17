import * as Menu from "@radix-ui/react-dropdown-menu";
import { FolderOpen, Plus, SquareTerminal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cableFor } from "@/lib/cables";
import { rememberFolder } from "@/lib/folders";
import { chooseFolder } from "@/lib/os";
import { useProfiles, useRpc } from "@/lib/queries";
import { inTauri } from "@/lib/rpc";
import { attach, folderName, type Tab, useTabs } from "@/lib/tabs";
import { useUi } from "@/shell/store";
import { Button } from "@/shell/ui";

/** The xterm.js view of one tab; the terminal itself outlives this component. */
function TabView({ tab }: { tab: Tab }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let detach: (() => void) | null = null;
    let gone = false;
    void attach(tab.key, el).then((fn) => {
      if (gone) fn();
      else detach = fn;
    });
    return () => {
      gone = true;
      detach?.();
    };
  }, [tab.key]);
  return <div ref={box} className="h-full w-full overflow-hidden p-2" />;
}

/** Each tab runs Claude Code for one profile in one folder, then a shell. */
export function Terminals() {
  const { profiles } = useProfiles();
  const usage = useRpc("usage.list", {});
  const warnAt = useUi((s) => s.warnAt);
  const claudePath = useUi((s) => s.claudePath.trim());
  const { tabs, active, add, close, select } = useTabs();
  const [folder, setFolder] = useState<string | null>(null);
  const current = tabs.find((t) => t.key === active) ?? null;

  const open = (name: string) => {
    const p = profiles.find((x) => x.name === name);
    if (!p) return;
    if (folder) rememberFolder(folder);
    add({
      profile: p.name,
      configDir: p.dir,
      isDefault: p.default,
      cwd: folder ?? undefined,
      claude: claudePath || null,
    });
  };

  const newTab = (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button size="sm" variant="quiet" className="mb-1" aria-label="New terminal">
          <Plus size={15} aria-hidden />
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          className="z-50 min-w-56 rounded-lg border border-line-strong bg-pane p-1 text-[13px] shadow-lg"
        >
          <Menu.Label className="px-2 py-1 text-ink-3">
            Claude Code in {folder ? folderName(folder) : "your home folder"}, with
          </Menu.Label>
          {profiles.map((p) => (
            <Menu.Item
              key={p.name}
              onSelect={() => open(p.name)}
              className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-hover"
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: cableFor(p.name, profiles) }}
              />
              {p.name}
              {p.label ? <span className="text-ink-3">{p.label}</span> : null}
            </Menu.Item>
          ))}
          {inTauri() ? (
            <>
              <Menu.Separator className="my-1 h-px bg-line" />
              <Menu.Item
                onSelect={async () => setFolder((await chooseFolder()) ?? folder)}
                className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-hover"
              >
                <FolderOpen size={14} aria-hidden />
                Choose the folder…
              </Menu.Item>
            </>
          ) : null}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );

  return (
    <div className="flex h-full flex-col">
      <div
        role="tablist"
        aria-label="Terminals"
        className="flex items-end gap-1 overflow-x-auto border-b border-line bg-sidebar px-3 pt-2"
      >
        {tabs.map((t) => {
          const five = usage.data?.usage.find((u) => u.profile === t.profile)?.fiveHour;
          const used = five ? Math.round(five.used) : null;
          const name = `${t.profile}: ${folderName(t.cwd)}`;
          return (
            <div
              key={t.key}
              className={`flex h-9 shrink-0 items-center rounded-t-lg border border-b-0 ${
                t.key === active
                  ? "border-line bg-[#101214] text-[#e9ebed]"
                  : "border-transparent text-ink-2 hover:bg-hover"
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={t.key === active}
                onClick={() => select(t.key)}
                className="flex h-full items-center gap-2 pr-1 pl-3"
              >
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ background: cableFor(t.profile, profiles) }}
                />
                <span className={t.state === "ended" || t.state === "failed" ? "opacity-60" : ""}>
                  {name}
                </span>
                {used !== null ? (
                  <span className={used >= warnAt ? "text-hot" : "opacity-60"}>{used}%</span>
                ) : null}
              </button>
              <button
                type="button"
                aria-label={`Close ${name}`}
                onClick={() => close(t.key)}
                className="mr-1 grid size-6 place-items-center rounded opacity-60 hover:opacity-100"
              >
                <X size={13} aria-hidden />
              </button>
            </div>
          );
        })}
        {newTab}
      </div>
      <div className="relative flex-1 bg-[#101214]">
        {current ? (
          <div
            role="tabpanel"
            aria-label={`${current.profile} terminal`}
            className="absolute inset-0"
          >
            <TabView key={current.key} tab={current} />
          </div>
        ) : (
          <div className="grid h-full place-items-center p-8 text-center text-[#b9bfc5]">
            <div className="max-w-sm space-y-3">
              <SquareTerminal size={28} className="mx-auto opacity-60" aria-hidden />
              <p>
                Open Claude Code with a profile here. Each tab keeps running while you look at other
                pages, until you close it or quit dummie.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {profiles.map((p) => (
                  <Button key={p.name} size="sm" onClick={() => open(p.name)}>
                    {p.name}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
