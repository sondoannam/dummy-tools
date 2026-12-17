import { createRoute } from "@tanstack/react-router";
import { Camera } from "lucide-react";
import type { AppModule } from "@/shell/registry";
import { Snap } from "./Snap";

export const snapModule: AppModule = {
  id: "snap",
  title: "Tools",
  nav: [{ path: "/snap", title: "Snap", icon: Camera }],
  routes: (parent) => [
    createRoute({ getParentRoute: () => parent, path: "snap", component: Snap }),
  ],
  commands: [
    {
      id: "snap.new",
      title: "Make a picture of code",
      keywords: ["snap", "screenshot", "image", "share", "carbon"],
      run: ({ go }) => go("/snap"),
    },
  ],
};
