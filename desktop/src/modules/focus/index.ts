import { createRoute } from "@tanstack/react-router";
import { Grid3x3 } from "lucide-react";
import type { AppModule } from "@/shell/registry";
import { SchulteHistory } from "./schulte/History";
import { HISTORY_PATH, TRAIN_PATH } from "./schulte/parts";
import { Schulte } from "./schulte/Schulte";

/** Drills that warm up attention. The Schulte table is the first. */
export const focusModule: AppModule = {
  id: "focus",
  title: "Focus",
  nav: [{ path: TRAIN_PATH, title: "Schulte table", icon: Grid3x3 }],
  routes: (parent) => [
    createRoute({ getParentRoute: () => parent, path: "focus/schulte", component: Schulte }),
    createRoute({
      getParentRoute: () => parent,
      path: "focus/schulte/history",
      component: SchulteHistory,
    }),
  ],
  commands: [
    {
      id: "focus.schulte",
      title: "Train with a Schulte table",
      keywords: ["focus", "attention", "schulte", "grid", "warm up", "gorbov"],
      run: ({ go }) => go(TRAIN_PATH),
    },
    {
      id: "focus.schulte.history",
      title: "See Schulte table history",
      keywords: ["focus", "schulte", "times", "streak", "stats"],
      run: ({ go }) => go(HISTORY_PATH),
    },
  ],
};
