import type { AppModule } from "@/shell/registry";
import { claudeModule } from "./claude";
import { strucviewModule } from "./strucview";

/** Every tool in the app, in sidebar order. */
export const modules: AppModule[] = [claudeModule, strucviewModule];
