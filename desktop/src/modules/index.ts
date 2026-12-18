import type { AppModule, NavItem, PaletteCommand } from "@/shell/registry";
import { claudeModule } from "./claude";
import { focusModule } from "./focus";
import { snapModule } from "./snap";
import { strucviewModule } from "./strucview";

/** Every tool in the app, in sidebar order. */
export const modules: AppModule[] = [claudeModule, strucviewModule, snapModule, focusModule];

export interface ModuleGroup {
  title: string;
  nav: NavItem[];
  commands: PaletteCommand[];
}

/** Modules that share a title share one heading in the sidebar and the palette. */
export const moduleGroups: ModuleGroup[] = modules.reduce<ModuleGroup[]>((groups, m) => {
  const group = groups.find((g) => g.title === m.title);
  if (group) {
    group.nav.push(...m.nav);
    group.commands.push(...(m.commands ?? []));
  } else {
    groups.push({ title: m.title, nav: [...m.nav], commands: [...(m.commands ?? [])] });
  }
  return groups;
}, []);
