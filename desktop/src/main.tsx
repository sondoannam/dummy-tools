import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/600.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyAppIcon } from "./lib/appIcon";
import { followChanges } from "./lib/live";
import { setNavigator } from "./lib/nav";
import { OPEN_TAB_EVENT, openTerminal, type TerminalRequest } from "./lib/os";
import { inTauri, rpc } from "./lib/rpc";
import { makeRouter } from "./router";
import { Background } from "./shell/Background";
import { applyTheme, useUi } from "./shell/store";

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: false, refetchOnWindowFocus: true } },
});
const router = makeRouter(
  location.hash.startsWith("#") && location.hash.length > 1 ? `/${location.hash.slice(1)}` : "/",
);
applyTheme(useUi.getState().theme);
// The Dock forgets a picked icon when the app quits: show it again on each start.
if (useUi.getState().appIcon !== "marker") void applyAppIcon(useUi.getState().appIcon);
void followChanges(client);
setNavigator((to) => void router.navigate({ to }));
// The popover asks for tabs here, where they live.
if (inTauri()) {
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<TerminalRequest>(OPEN_TAB_EVENT, (event) => void openTerminal(event.payload)),
  );
}
// Status lines that record usage run ~/.dummie/bin/dummie: keep it pointing at this core
if (inTauri()) void rpc("app.installShim", {}).catch(() => {});

// The browser preview keeps its place in memory; mirror it as a plain #name so a
// view can be reloaded or sent as a link.
if (!inTauri()) {
  router.subscribe("onResolved", ({ toLocation }) => {
    const name = toLocation.pathname.replace(/^\//, "");
    history.replaceState(null, "", name ? `#${name}` : location.pathname + location.search);
  });
}

const el = document.getElementById("root");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={client}>
          {inTauri() ? <Background /> : null}
          <RouterProvider router={router} />
        </QueryClientProvider>
      </MotionConfig>
    </StrictMode>,
  );
}
