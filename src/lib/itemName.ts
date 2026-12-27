/** Items are matched by name, so every saved name must go through this first. */
export const normaliseItemName = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();

/** The unique key used to find a user's existing item by name. */
export const itemKey = (name: string, owner: string) => `${name}:${owner}`;
