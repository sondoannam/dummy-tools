/** Six cable colours, given to profiles in the order they were added. */
const CABLES = 6;

export function cable(index: number): string {
  return `var(--cable-${(index % CABLES) + 1})`;
}

export function cableFor(name: string, order: readonly { name: string }[]): string {
  const i = order.findIndex((p) => p.name === name);
  return cable(i < 0 ? CABLES - 1 : i);
}
