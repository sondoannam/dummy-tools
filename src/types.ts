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

/**
 * Options for the translate command
 */
export interface TranslateCommandOptions {
  from: string;
  to: string;
}
