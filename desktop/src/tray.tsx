import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/600.css";
import "./styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { followChanges } from "./lib/live";
import { setSurface } from "./lib/nav";
import { applyTheme, useUi } from "./shell/store";
import { TrayPopover } from "./tray/TrayPopover";

setSurface("tray");
document.documentElement.classList.add("tray-window");
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
applyTheme(useUi.getState().theme);
void followChanges(client);

async function openApp() {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("show_main_window");
}

const el = document.getElementById("root");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={client}>
          <TrayPopover onOpenApp={() => void openApp()} />
        </QueryClientProvider>
      </MotionConfig>
    </StrictMode>,
  );
}
