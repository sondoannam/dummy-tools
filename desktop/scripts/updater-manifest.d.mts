export interface Bundle {
  name: string;
  signature: string;
}

export interface Manifest {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, { url: string; signature: string }>;
}

export const KINDS: { suffix: string; platforms: string[] }[];
export const REQUIRED: string[];

export function buildManifest(input: {
  version: string;
  tag: string;
  repo: string;
  notes?: string;
  pubDate?: string;
  files: Bundle[];
}): Manifest;

export function readBundles(dir: string): Bundle[];
