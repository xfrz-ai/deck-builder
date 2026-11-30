// The ids of a custom slide's elements: their own, or "e" and their position
// (the third element is e3). When another element already uses that id, the
// next free number is taken. Shared by the builder and the CLI's element
// commands, so both name elements the same way.

export const CUSTOM_LAYOUT_ID = "custom";

export function customElementIds(elements: readonly unknown[]): string[] {
  const own = elements.map((element) =>
    typeof element === "object" && element !== null && typeof (element as { id?: unknown }).id === "string" ? (element as { id: string }).id : undefined,
  );
  const used = new Set(own.filter((id): id is string => Boolean(id)));
  return own.map((id, index) => {
    if (id) return id;
    let next = index + 1;
    while (used.has(`e${next}`)) next++;
    used.add(`e${next}`);
    return `e${next}`;
  });
}
