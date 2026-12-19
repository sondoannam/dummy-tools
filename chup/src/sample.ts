/** The first picture a visitor sees: short, real code that reads well at a glance. */
export const SAMPLE = `export async function chup(code: string) {
  const picture = await render(code, {
    theme: "tokyo-night",
    background: "ridge",
  });
  return picture.toPng({ scale: 2 });
}`;
