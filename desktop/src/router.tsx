import {
  createHashHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { inTauri } from "@/lib/rpc";
import { modules } from "@/modules";
import { Backups } from "@/modules/claude/Backups";
import { Layout } from "@/shell/Layout";
import { Settings } from "@/shell/Settings";
import { MenuBarPreview } from "@/tray/MenuBarPreview";

const root = createRootRoute({ component: Layout });

const routes = [
  ...modules.flatMap((m) => m.routes(root)),
  createRoute({ getParentRoute: () => root, path: "backups", component: Backups }),
  createRoute({ getParentRoute: () => root, path: "settings", component: Settings }),
  createRoute({ getParentRoute: () => root, path: "menu-bar", component: MenuBarPreview }),
];

export function makeRouter(initial = "/") {
  // The app keeps its place in the hash. The browser preview runs inside pages
  // that own the address bar, so it keeps its place in memory.
  const history = inTauri()
    ? createHashHistory()
    : createMemoryHistory({ initialEntries: [initial] });
  return createRouter({ routeTree: root.addChildren(routes), history });
}
