import { createRoute } from "@tanstack/react-router";
import { FolderTree } from "lucide-react";
import type { AppModule } from "@/shell/registry";
import { Strucview } from "./Strucview";

export const strucviewModule: AppModule = {
  id: "strucview",
  title: "Tools",
  nav: [{ path: "/strucview", title: "strucview", icon: FolderTree }],
  routes: (parent) => [
    createRoute({ getParentRoute: () => parent, path: "strucview", component: Strucview }),
  ],
  commands: [
    {
      id: "strucview.copy",
      title: "Copy a folder tree",
      keywords: ["tree", "structure"],
      run: ({ go }) => go("/strucview"),
    },
  ],
};
