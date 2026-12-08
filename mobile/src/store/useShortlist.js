import { create } from './createStore';

import { bookmarks as bookmarksApi } from '../api/endpoints';

/**
 * The student's saved shortlist, shared between the results, explore, detail
 * and shortlist screens so a heart tapped in one place is filled in everywhere.
 */
export const useShortlist = create((set, get) => ({
  items: [],
  savedIds: [],
  loading: false,
  error: null,

  async load() {
    set({ loading: true, error: null });
    try {
      const { items } = await bookmarksApi.list();
      set({
        items,
        savedIds: items.map((item) => item.programId),
        loading: false,
      });
    } catch (error) {
      set({ error: error.message, loading: false });
    }
  },

  isSaved(programId) {
    return get().savedIds.includes(programId);
  },

  /**
   * Optimistic toggle: the tap feels instant, and the list is reloaded from the
   * server afterwards so the two can never drift apart for long.
   */
  async toggle(programId, extras = {}) {
    const saved = get().isSaved(programId);
    set({
      savedIds: saved
        ? get().savedIds.filter((id) => id !== programId)
        : [...get().savedIds, programId],
    });

    try {
      if (saved) {
        await bookmarksApi.remove(programId);
        set({ items: get().items.filter((item) => item.programId !== programId) });
      } else {
        await bookmarksApi.add(programId, extras);
        await get().load();
      }
      return !saved;
    } catch (error) {
      // Roll back so the icon never lies about what the server stored.
      set({
        savedIds: saved
          ? [...get().savedIds, programId]
          : get().savedIds.filter((id) => id !== programId),
        error: error.message,
      });
      throw error;
    }
  },

  clear() {
    set({ items: [], savedIds: [], error: null });
  },
}));
