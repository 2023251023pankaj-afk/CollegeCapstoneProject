import { create } from './createStore';

import { bookmarks as bookmarksApi } from '../api/endpoints';

// Only the newest load may write to the store: a slow, older reply would put
// back a course the student has just removed.
let latestLoad = 0;

// Courses with a save or removal on its way to the server, and what the student
// asked for. A second tap waits for the first, and a load that arrives in
// between keeps the student's choice.
const pending = new Map();

/**
 * The student's saved shortlist, shared between the results, explore, detail
 * and shortlist screens so a heart tapped in one place is filled in everywhere.
 */
export const useShortlist = create((set, get) => ({
  items: [],
  savedIds: [],
  loading: false,
  loaded: false, // true once the server has answered; until then "empty" is a guess
  error: null,

  async load() {
    latestLoad += 1;
    const thisLoad = latestLoad;
    set({ loading: true, error: null });
    try {
      const { items } = await bookmarksApi.list();
      if (thisLoad !== latestLoad) return;
      const saved = new Set(items.map((item) => item.programId));
      pending.forEach((wanted, programId) => {
        if (wanted) saved.add(programId);
        else saved.delete(programId);
      });
      set({ items, savedIds: [...saved], loading: false, loaded: true });
    } catch (error) {
      if (thisLoad === latestLoad) set({ error: error.message, loading: false });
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
    if (pending.has(programId)) return;
    const saving = !get().isSaved(programId);
    const mark = (saved) => {
      const others = get().savedIds.filter((id) => id !== programId);
      set({ savedIds: saved ? [...others, programId] : others });
    };

    pending.set(programId, saving);
    mark(saving);
    try {
      if (saving) await bookmarksApi.add(programId, extras);
      else await bookmarksApi.remove(programId);
    } catch (error) {
      // Not found on removal means it is already gone, which is what was asked.
      if (saving || error.status !== 404) {
        // Roll back so the icon never lies about what the server stored.
        if (pending.delete(programId)) mark(!saving);
        throw error;
      }
    }

    // `clear` empties the map, so a reply after sign-out changes nothing.
    if (!pending.delete(programId)) return;
    if (!saving) set({ items: get().items.filter((item) => item.programId !== programId) });
    await get().load();
  },

  clear() {
    latestLoad += 1;
    pending.clear();
    set({ items: [], savedIds: [], loading: false, loaded: false, error: null });
  },
}));
