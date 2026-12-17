import * as Menu from "@radix-ui/react-dropdown-menu";
import { FolderOpen, House } from "lucide-react";
import type { ReactNode } from "react";
import { recentFolders, shortPath } from "@/lib/folders";
import { chooseFolder, openTerminal } from "@/lib/os";
import { inTauri } from "@/lib/rpc";
import { folderName } from "@/lib/tabs";

const item =
  "flex cursor-default items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-hover";

interface Props {
  profile: { name: string; dir: string; default?: boolean };
  /** The button that opens the menu. */
  children: ReactNode;
  align?: "start" | "end";
}

/** Open Claude Code with a profile, in a folder picked from the recent ones or the disk. */
export function OpenMenu({ profile, children, align = "end" }: Props) {
  const open = (cwd?: string) =>
    openTerminal({
      profile: profile.name,
      configDir: profile.dir,
      isDefault: profile.default,
      cwd,
    });
  const recent = recentFolders();
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={align}
          sideOffset={4}
          className="z-50 max-w-80 min-w-56 rounded-lg border border-line-strong bg-pane p-1 text-[13px] shadow-lg"
        >
          <Menu.Label className="px-2 py-1 text-ink-3">Open {profile.name} in</Menu.Label>
          {recent.map((folder) => (
            <Menu.Item key={folder} onSelect={() => void open(folder)} className={item}>
              <FolderOpen size={14} aria-hidden className="shrink-0 text-ink-3" />
              <span className="shrink-0">{folderName(folder)}</span>
              <span className="truncate text-ink-3">{shortPath(folder)}</span>
            </Menu.Item>
          ))}
          <Menu.Item onSelect={() => void open()} className={item}>
            <House size={14} aria-hidden className="shrink-0 text-ink-3" />
            Home folder
          </Menu.Item>
          {inTauri() ? (
            <>
              <Menu.Separator className="my-1 h-px bg-line" />
              <Menu.Item
                onSelect={async () => {
                  const folder = await chooseFolder();
                  if (folder) await open(folder);
                }}
                className={item}
              >
                <FolderOpen size={14} aria-hidden className="shrink-0" />
                Choose a folder…
              </Menu.Item>
            </>
          ) : null}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
