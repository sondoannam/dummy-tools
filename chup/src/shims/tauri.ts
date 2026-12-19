/** Never reached in the browser: every caller checks inTauri() first. */
export function invoke<T>(command: string, _args?: unknown): Promise<T> {
  return Promise.reject(new Error(`${command} is only in the desktop app`));
}
