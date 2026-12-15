import type { AnyRoute } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";

/**
 * A tool in the app. The shell builds the sidebar, the command palette and the
 * routes from these, so adding a tool means one module here and one RPC module in
 * the core (`src/rpc/modules/`).
 */
export interface AppModule {
  id: string;
  /** Heading of the module's group in the sidebar. */
  title: string;
  nav: NavItem[];
  routes: (parent: AnyRoute) => AnyRoute[];
  commands?: PaletteCommand[];
}

export interface NavItem {
  path: string;
  title: string;
  icon: LucideIcon;
}

export interface CommandContext {
  go: (path: string) => void;
}

export interface PaletteCommand {
  id: string;
  title: string;
  /** More words the palette matches on. */
  keywords?: string[];
  run: (ctx: CommandContext) => void;
}
