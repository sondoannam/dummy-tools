import * as os from "node:os";
import * as path from "node:path";
import { loadConfig } from "../../config";
import { buildTree, formatTree, parseLevel } from "../../strucview";
import type { TreeFormat, TreeNode } from "../../types";
import type { Methods } from "../protocol";
import { ErrorCode } from "../protocol";
import { params, RpcError, type RpcModule } from "../server";

const FORMATS: readonly TreeFormat[] = ["text", "md", "json"];

function count(node: TreeNode): number {
  return (node.children ?? []).reduce((n, child) => n + 1 + count(child), 0);
}

function level(value: unknown, fallback: string | number | undefined): number {
  if (value === "all") return Number.POSITIVE_INFINITY;
  if (value === undefined) return parseLevel(String(fallback ?? 3));
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new RpcError(
      ErrorCode.InvalidParams,
      '"level" must be a whole number of 0 or more, or "all"',
    );
  }
  return value;
}

export const methods: RpcModule["methods"] = {
  /** The tree of one folder, read the way `dummie strucview` reads it, without prompts. */
  "strucview.tree": async (raw): Promise<Methods["strucview.tree"]["result"]> => {
    const p = params.object(raw);
    const given = params.string(p, "dir");
    // The app shows paths with "~" the way the CLI prints them.
    const dir =
      given === "~" || /^~[\\/]/.test(given) ? path.join(os.homedir(), given.slice(1)) : given;
    const config = loadConfig().strucview ?? {};
    const format = p.format === undefined ? (config.format ?? "text") : p.format;
    if (!FORMATS.includes(format as TreeFormat)) {
      throw new RpcError(ErrorCode.InvalidParams, '"format" must be "text", "md" or "json"');
    }
    const tree = await buildTree({
      dirPath: dir,
      maxDepth: level(p.level, config.level),
      skipDirs: [...(config.skip ?? []), ...(params.optStrings(p, "skip") ?? [])],
      interactive: false,
      gitignore: params.optBool(p, "gitignore") ?? config.gitignore ?? false,
      dirsOnly: params.optBool(p, "dirsOnly") ?? config.dirsOnly ?? false,
    });
    return { tree, output: formatTree(tree, format as TreeFormat), entries: count(tree) };
  },
};
