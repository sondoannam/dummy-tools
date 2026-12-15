import { useQuery } from "@tanstack/react-query";
import { checkForUpdate } from "@/lib/shell";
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
    refetchOnWindowFocus: false,
    retry: false,
  });
}
