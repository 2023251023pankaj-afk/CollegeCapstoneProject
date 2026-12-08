import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from './createStore';

import { STORAGE_KEYS } from '../config';
import { hydrateBaseUrl, setAuthToken } from '../api/client';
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
    try {
      const [token, cachedUser] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.token),
        AsyncStorage.getItem(STORAGE_KEYS.user),
      ]);

      if (!token) {
        set({ status: 'signedOut', token: null, user: null });
        return;
      }

      setAuthToken(token);
      // Show the cached user immediately, then confirm with the server. If the
      // token has expired the refresh fails and we fall back to signed out.
      set({ token, user: cachedUser ? JSON.parse(cachedUser) : null, status: 'signedIn' });

      try {
        const { user } = await authApi.me();
        await AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
        set({ user });
      } catch (error) {
        if (error.isAuthError) await get().signOut();
        // A network error keeps the cached session: offline should not sign
        // the student out of their own shortlist.
      }
    } catch {
      set({ status: 'signedOut', token: null, user: null });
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

  async signOut() {
    setAuthToken(null);
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.token,
      STORAGE_KEYS.user,
      STORAGE_KEYS.lastResults,
    ]);
    set({ status: 'signedOut', token: null, user: null });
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
