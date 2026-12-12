import { translate } from "@vitalets/google-translate-api";

/**
 * Debug mode can be enabled via the DEBUG=true environment variable
 * (set by the CLI's -d/--debug flag). Read at call time, because the CLI
 * sets it after this module is imported.
 */
function isDebugMode(): boolean {
  return process.env.DEBUG === "true" || process.argv.includes("--debug");
}

/**
 * Log debug information if debug mode is enabled
 */
function debug(...args: unknown[]): void {
  if (isDebugMode()) {
    console.log("[DEBUG]", ...args);
  }
}

/**
 * Translate text from source to target language with the Google Translate
 * web API. Throws with a short hint when the request fails (for example when
 * Google rate-limits the address with HTTP 429).
 */
export async function translateText(text: string, from = "en", to = "vi"): Promise<string> {
  debug(`Translating "${text}" from ${from} to ${to}`);
  try {
    const res = await translate(text, { from, to });
    debug(`Received translation: "${res.text}"`);
    return res.text;
  } catch (err) {
    debug("Translation request failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    const hint = /429|Too Many Requests/i.test(message)
      ? " (Google is rate-limiting this address; wait a while and try again)"
      : "";
    throw new Error(`Translation failed: ${message}${hint}`);
  }
}
