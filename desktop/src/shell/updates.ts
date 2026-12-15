import { useQuery } from "@tanstack/react-query";
import { checkForUpdate, type UpdateView } from "@/lib/shell";
import { useUi } from "./store";

export const UPDATE_KEY = ["update"] as const;

const HOUR = 60 * 60 * 1000;

/**
 * The update check, shared by the Settings row and the main window's background
 * work. With automatic checks off it runs only when Settings asks.
 */
export function useUpdate() {
  const auto = useUi((s) => s.autoUpdate);
  return useQuery({
    queryKey: UPDATE_KEY,
    queryFn: checkForUpdate,
    enabled: auto,
    staleTime: 6 * HOUR,
    refetchInterval: auto ? 12 * HOUR : false,
    // The main window is usually hidden; the app still checks from the menu bar.
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/**
 * The sentence the Settings row shows. A failed check comes before an older result,
 * so the row never says "newest" about a check that did not work.
 */
export function updateStatus(
  view: UpdateView | undefined,
  error: unknown,
  waiting: boolean,
): string {
  if (view && !view.enabled) {
    return `This build (${view.current}) does not update itself. New versions are on the project's GitHub Releases page.`;
  }
  if (error) return `Could not check for updates: ${String(error)}`;
  if (view?.available)
    return `dummie ${view.available.version} is ready. You have ${view.current}.`;
  if (view) return `You have the newest version, ${view.current}.`;
  return waiting ? "Checking…" : "Not checked yet.";
}
