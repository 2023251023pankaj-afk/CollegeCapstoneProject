import { useSyncExternalStore } from 'react';

/**
 * A tiny store, API-compatible with the slice of Zustand this app uses.
 *
 * Why not just use Zustand? It is a good library, but this is the whole of what
 * we need from it - about thirty lines on top of React's own
 * `useSyncExternalStore` - and one fewer dependency is one fewer thing to
 * install, version-match against the Expo SDK, and explain in a viva.
 *
 *   export const useThing = create((set, get) => ({
 *     value: 0,
 *     increment: () => set({ value: get().value + 1 }),
 *   }));
 *
 *   const value = useThing((s) => s.value);   // re-renders when state changes
 *   useThing.getState().increment();          // callable outside React
 *
 * One caveat, identical to Zustand's without a shallow comparator: a selector
 * must return something stable - a primitive, or a reference already held in
 * state. `useThing((s) => ({ a: s.a }))` builds a new object on every read and
 * will make React re-render forever.
 */
export function create(initializer) {
  let state;
  const listeners = new Set();

  const getState = () => state;

  const setState = (partial, replace = false) => {
    const next = typeof partial === 'function' ? partial(state) : partial;
    if (next === state) return;
    state = replace ? next : { ...state, ...next };
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const api = { getState, setState, subscribe };
  state = initializer(setState, getState, api);

  const identity = (value) => value;

  function useStore(selector = identity) {
    const read = () => selector(getState());
    return useSyncExternalStore(subscribe, read, read);
  }

  return Object.assign(useStore, api);
}

export default create;
