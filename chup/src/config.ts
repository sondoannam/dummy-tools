/** Where the Support menu points. An empty link is left out of the menu. */
export const SUPPORT = {
  githubSponsors: "https://github.com/sponsors/sondoannam",
  kofi: "",
};

export const REPO = "https://github.com/sondoannam/dummy-tools";
export const DUMMIE = "https://github.com/sondoannam/dummy-tools/releases";

/**
 * The preview build runs from a single page that only keeps the part after #, so there the
 * editor lives at #editor instead of /editor.
 */
export const IN_PREVIEW = import.meta.env.BASE_URL === "./";
export const HOME_HREF = IN_PREVIEW ? "#" : "/";
export const EDITOR_HREF = IN_PREVIEW ? "#editor" : "/editor";
/** Text the home page hands to the editor, such as a GitHub link typed there. */
export const PENDING_KEY = "chup:open";

/** True when the address asks for the editor rather than the home page. */
export function wantsEditor(): boolean {
  const { pathname, hash } = window.location;
  if (hash === "#editor" || hash.startsWith("#s=")) return true;
  return pathname.length > 1 && pathname !== "/index.html";
}
