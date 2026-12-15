import { type AnyRoute, createRoute } from "@tanstack/react-router";
import { Activity, Gauge, LayoutGrid, MessagesSquare, SquareTerminal, Users } from "lucide-react";
import type { AppModule } from "@/shell/registry";
import { Conversations } from "./Conversations";
import { Overview } from "./Overview";
import { Profiles } from "./Profiles";
import { Setup } from "./Setup";
import { Terminals } from "./Terminals";
import { Usage } from "./Usage";

const page = (parent: AnyRoute, path: string, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => parent, path, component });

export const claudeModule: AppModule = {
  id: "claude",
  title: "Claude Code",
  nav: [
    { path: "/", title: "Overview", icon: Gauge },
    { path: "/profiles", title: "Profiles", icon: Users },
    { path: "/setup", title: "Setup", icon: LayoutGrid },
    { path: "/conversations", title: "Conversations", icon: MessagesSquare },
    { path: "/usage", title: "Usage", icon: Activity },
    { path: "/terminals", title: "Terminals", icon: SquareTerminal },
  ],
  routes: (parent) => [
    page(parent, "/", Overview),
    page(parent, "profiles", Profiles),
    page(parent, "setup", Setup),
    page(parent, "conversations", Conversations),
    page(parent, "usage", Usage),
    page(parent, "terminals", Terminals),
  ],
  commands: [
    {
      id: "claude.add",
      title: "Add a profile",
      keywords: ["new", "account"],
      run: ({ go }) => go("/profiles"),
    },
    {
      id: "claude.apply",
      title: "Apply the shared setup",
      keywords: ["sync"],
      run: ({ go }) => go("/setup"),
    },
    {
      id: "claude.find",
      title: "Find a conversation",
      keywords: ["session", "resume"],
      run: ({ go }) => go("/conversations"),
    },
  ],
};
