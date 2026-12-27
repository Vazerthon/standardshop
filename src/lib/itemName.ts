/** Items are matched by name, so every saved name must go through this first. */
export const normaliseItemName = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();
