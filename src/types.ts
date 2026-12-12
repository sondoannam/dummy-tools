/**
 * Type definitions for dummie-tools
 */

/**
 * Options for the printTree function
 */
export interface PrintTreeOptions {
  /**
   * The root directory to print
   */
  dirPath: string;

  /**
   * Maximum depth (0-based) to traverse; Infinity for full depth
   */
  maxDepth: number;

  /**
   * @deprecated Unused; kept for backward compatibility.
   */
  prefix?: string;

  /**
   * @deprecated Unused; kept for backward compatibility.
   */
  depth?: number;

  /**
   * Directory names (e.g. "coverage") or paths relative to dirPath
   * (e.g. "packages/app/build", "./packages/app/build" or "packages\\app\\build")
   * to skip, in addition to the defaults
   */
  skipDirs?: Iterable<string>;

  /**
   * Whether to interactively prompt for skipping default directories.
   * Defaults to true only when both stdin and stdout are terminals.
   */
  interactive?: boolean;

  /**
   * Custom prompt used in interactive mode; resolves true to skip.
   * Defaults to a terminal y/n question.
   */
  prompt?: (dirName: string) => Promise<boolean>;

  /**
   * Hide what .gitignore files ignore (and the .git folder). Default false.
   */
  gitignore?: boolean;

  /**
   * List directories only. Default false.
   */
  dirsOnly?: boolean;

  /**
   * Output format for printTree. Default "text".
   */
  format?: TreeFormat;
}

/** "text" draws the tree, "md" wraps it in a code fence, "json" prints nested nodes. */
export type TreeFormat = "text" | "md" | "json";

/** One entry of a directory tree. */
export interface TreeNode {
  name: string;
  type: "dir" | "file" | "symlink";
  /** Where a symlink points. */
  target?: string;
  /** Entries of a directory that was read. */
  children?: TreeNode[];
  /** True for a directory at the depth limit, whose entries were not read. */
  truncated?: boolean;
}

/**
 * Entry info with file metadata
 */
export interface EntryInfo {
  /**
   * Entry name
   */
  entry: string;

  /**
   * Full path to the entry
   */
  fullPath: string;

  /**
   * File stats
   */
  stats: import("fs").Stats;

  /**
   * Whether the entry is a directory
   */
  isDirectory: boolean;
}

/**
 * Options for the strucview command
 */
export interface StrucViewCommandOptions {
  /**
   * Maximum depth level to display
   * Use "la" for all levels or a number
   */
  level: string;

  /**
   * Directory path to scan
   */
  dir: string;

  /**
   * List of directory names to skip
   * Can be repeated multiple times
   */
  skip: string[];

  /**
   * Whether to interactively prompt for skipping directories
   */
  interactive: boolean;

  /** Respect .gitignore files (undefined: use the config file). */
  gitignore?: boolean;

  /** List directories only. */
  dirsOnly?: boolean;

  /** Wrap the tree in a markdown code fence. */
  md?: boolean;

  /** Print the tree as JSON. */
  json?: boolean;

  /** Also copy the output to the clipboard. */
  copy?: boolean;
}

/**
 * Base interface for all command options
 */
export interface BaseCommandOptions {
  /**
   * Parent command options, if any
   */
  parent?: Record<string, unknown>;
}

/**
 * Type guard to check if a value is a string
 *
 * @param value - The value to check
 * @returns True if the value is a string, false otherwise
 */
export function isString(value: unknown): value is string {
  return typeof value === "string";
}

/**
 * Type guard to check if a value is a number
 *
 * @param value - The value to check
 * @returns True if the value is a number, false otherwise
 */
export function isNumber(value: unknown): value is number {
  return typeof value === "number" && !Number.isNaN(value);
}

/**
 * Type guard to check if a value is an object
 *
 * @param value - The value to check
 * @returns True if the value is an object, false otherwise
 */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
