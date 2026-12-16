/**
 * Pasted code often brings the indent of the place it came from and blank lines around it.
 * This drops both, so the picture starts at the left edge. Lines inside keep their shape.
 */
export function tidy(code: string): string {
  const lines = code.replace(/\r\n?/g, "\n").replace(/\t/g, "  ").split("\n");
  while (lines.length && lines[0].trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  const indents = lines.filter((l) => l.trim() !== "").map((l) => l.length - l.trimStart().length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => (l.trim() === "" ? "" : l.slice(cut).trimEnd())).join("\n");
}
