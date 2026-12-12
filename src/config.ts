import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { TreeFormat } from "./types";

/** Settings read from ~/.dummie/config.json. Command-line flags win over them. */
export interface DummieConfig {
  strucview?: {
    level?: string | number;
    skip?: string[];
    gitignore?: boolean;
    dirsOnly?: boolean;
    interactive?: boolean;
    format?: TreeFormat;
  };
  claude?: {
    /** Where `dummie claude` keeps its store (default ~/.dummie/claude). */
    storeDir?: string;
  };
}

/** The config file. DUMMIE_CONFIG overrides the location (used by tests). */
export function configPath(): string {
  return process.env.DUMMIE_CONFIG
    ? path.resolve(process.env.DUMMIE_CONFIG)
    : path.join(os.homedir(), ".dummie", "config.json");
}

const FORMATS = ["text", "md", "json"];

/** Read and check the config file; a missing file is an empty config. */
export function loadConfig(file = configPath()): DummieConfig {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  const problems = validate(data);
  if (problems.length > 0) throw new Error(`${file}: ${problems.join("; ")}`);
  return data as DummieConfig;
}

function validate(data: unknown): string[] {
  const problems: string[] = [];
  const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObj(data)) return ["the file must hold a JSON object"];

  const sv = data.strucview;
  if (sv !== undefined) {
    if (!isObj(sv)) problems.push("strucview must be an object");
    else {
      if (sv.level !== undefined && !["string", "number"].includes(typeof sv.level)) {
        problems.push('strucview.level must be a number or "la"');
      }
      if (
        sv.skip !== undefined &&
        !(Array.isArray(sv.skip) && sv.skip.every((s) => typeof s === "string"))
      ) {
        problems.push("strucview.skip must be a list of names or paths");
      }
      for (const key of ["gitignore", "dirsOnly", "interactive"]) {
        if (sv[key] !== undefined && typeof sv[key] !== "boolean") {
          problems.push(`strucview.${key} must be true or false`);
        }
      }
      if (sv.format !== undefined && !FORMATS.includes(sv.format as string)) {
        problems.push('strucview.format must be "text", "md" or "json"');
      }
    }
  }
  const cl = data.claude;
  if (cl !== undefined) {
    if (!isObj(cl)) problems.push("claude must be an object");
    else if (cl.storeDir !== undefined && typeof cl.storeDir !== "string") {
      problems.push("claude.storeDir must be a path");
    }
  }
  return problems;
}

/** Expand a leading ~ to the home directory. */
export function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") || p.startsWith("~\\")
    ? path.join(os.homedir(), p.slice(1))
    : p;
}
