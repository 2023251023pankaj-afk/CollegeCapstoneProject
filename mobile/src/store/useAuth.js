import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from './createStore';
import { useShortlist } from './useShortlist';

import { STORAGE_KEYS } from '../config';
import { hydrateBaseUrl, setAuthToken, setUnauthorizedHandler } from '../api/client';
import { auth as authApi, profile as profileApi } from '../api/endpoints';

/**
 * Auth + student profile state.
 *
 * The token and a copy of the user are persisted so the app opens straight to
 * the results screen on a second launch instead of asking a student to sign in
 * every time.
 */
export const useAuth = create((set, get) => ({
  status: 'loading', // loading | signedOut | signedIn
  token: null,
  user: null,
  error: null,

  /**
   * Bumped on every successful profile save.
   *
   * Screens whose content is derived from the profile watch this number rather
   * than deep-comparing the profile object. A counter cannot silently fail to
   * register a change the way a JSON.stringify comparison can, and the
   * consequence of that failure - a stale recommendation list that quietly
   * ignores the student's new home city - is invisible until someone checks
   * the numbers by hand.
   */
  profileVersion: 0,

  /** Called once at start-up. */
  async restore() {
    await hydrateBaseUrl();
    let token = null;
    let cachedUser = null;
    try {
      let stored;
      [token, stored] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.token),
        AsyncStorage.getItem(STORAGE_KEYS.user),
      ]);
      cachedUser = JSON.parse(stored);
    } catch {
      /* an unreadable copy is no loss: the server has the real one */
    }

    if (!token) {
      set({ status: 'signedOut', token: null, user: null });
      return;
    }

    setAuthToken(token);
    // Show the cached user immediately, then confirm with the server. Without a
    // copy, wait: an unknown user looks the same as one who never finished
    // onboarding, and would be sent through all four steps again.
    set({ token, user: cachedUser, status: cachedUser ? 'signedIn' : 'loading' });

    const { profileVersion } = get();
    try {
      const { user } = await authApi.me();
      // Signed out, or saved a newer profile, while this was on its way.
      if (get().token !== token || get().profileVersion !== profileVersion) return;
      set({ user, status: 'signedIn' });
      await AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
    } catch (error) {
      // An expired token has already signed the student out (see the handler
      // below). Any other failure keeps the cached session: offline should not
      // sign them out of their own shortlist.
      if (get().token === token && get().status === 'loading') {
        setAuthToken(null);
        set({ status: 'signedOut', token: null, error: error.message });
      }
    }
  },

  async persist(token, user) {
    setAuthToken(token);
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.token, token],
      [STORAGE_KEYS.user, JSON.stringify(user)],
    ]);
    set({ token, user, status: 'signedIn', error: null });
  },

  async signIn(email, password) {
    set({ error: null });
    const { token, user } = await authApi.login(email.trim(), password);
    await get().persist(token, user);
    return user;
  },

  async signUp(name, email, password) {
    set({ error: null });
    const { token, user } = await authApi.register(name.trim(), email.trim(), password);
    await get().persist(token, user);
    return user;
  },

  /** `reason` is shown on the welcome screen when the student did not ask for this. */
  async signOut(reason = null) {
    setAuthToken(null);
    useShortlist.getState().clear();
    set({ status: 'signedOut', token: null, user: null, error: reason });
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.token,
      STORAGE_KEYS.user,
      STORAGE_KEYS.lastResults,
    ]);
  },

  /** Partial profile save - used by every onboarding step and the sliders. */
  async saveProfile(payload) {
    const updated = await profileApi.update(payload);
    const user = {
      ...get().user,
      profile: updated.profile,
      preferences: updated.preferences,
      weights: updated.weights,
      onboardingComplete: updated.onboardingComplete,
    };
    await AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
    set({ user, profileVersion: get().profileVersion + 1 });
    return updated;
  },

  hasRank() {
    const exams = get().user?.profile?.exams || {};
    return Object.values(exams).some((entry) => entry && entry.rank);
  },
}));

// A token lasts a limited time. Without this the app stayed "signed in" and
// every screen failed with an error that no retry could clear.
setUnauthorizedHandler(() => {
  useAuth.getState().signOut('Your session has ended. Please sign in again.');
});
