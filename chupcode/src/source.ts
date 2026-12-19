import { fetchGithubFile, parseGithubLink } from "@chup/github";

export interface Source {
  code: string;
  /** The file's name, for the window title. */
  name: string;
  lang: string | null;
  /** Lines left out at the end, when a long file was cut. */
  cut: number;
}

/** True when the text looks like a link to a file on GitHub rather than a path on disk. */
export function isGithubLink(text: string): boolean {
  return /^(https?:\/\/)?(www\.)?(github\.com|raw\.githubusercontent\.com)\//i.test(text.trim());
}

/** A public file on GitHub, with any #L10-L20 range from the link. */
export async function fromGithub(link: string): Promise<Source> {
  const file = parseGithubLink(link);
  if (!file) throw new Error("That is not a link to a file on GitHub.");
  const got = await fetchGithubFile(file);
  return { code: got.code, name: got.name, lang: got.lang, cut: got.cut };
}
