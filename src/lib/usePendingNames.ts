import { create } from "zustand";
import { persist } from "zustand/middleware";

const MAX_NAMES = 200;

interface PendingNamesState {
  names: Record<string, string>;
}

/**
 * InstantDB only links a list or template entry to a brand-new item once the
 * server has replied, so until then (e.g. when offline) the entry has no name.
 * This remembers, by entry id, the name that was entered so it can still be shown.
 */
const usePendingNamesStore = create<PendingNamesState>()(
  persist((): PendingNamesState => ({ names: {} }), { name: "pending-names" }),
);

export const usePendingNames = () =>
  usePendingNamesStore((state) => state.names);

export const rememberPendingNames = (names: Record<string, string>) =>
  usePendingNamesStore.setState((state) => ({
    names: Object.fromEntries(
      Object.entries({ ...state.names, ...names }).slice(-MAX_NAMES),
    ),
  }));
