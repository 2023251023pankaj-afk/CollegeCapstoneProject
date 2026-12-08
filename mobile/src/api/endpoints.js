import { api } from './client';

/**
 * Every server call the app makes, in one file. Screens import from here rather
 * than building URLs inline, so a route change is a single edit.
 */

export const auth = {
  register: (name, email, password) =>
    api.post('/auth/register', { name, email, password }, { auth: false }),
  login: (email, password) => api.post('/auth/login', { email, password }, { auth: false }),
  me: () => api.get('/auth/me'),
};

export const profile = {
  get: () => api.get('/profile'),
  update: (payload) => api.put('/profile', payload),
};

export const colleges = {
  list: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') query.append(key, String(value));
    });
    const suffix = query.toString();
    return api.get(`/colleges${suffix ? `?${suffix}` : ''}`);
  },
  filters: () => api.get('/colleges/filters'),
  detail: (collegeId) => api.get(`/colleges/${encodeURIComponent(collegeId)}`),
  compare: (programIds) => api.post('/colleges/compare', { programIds }),
};

export const recommendations = {
  fetch: (payload = {}) => api.post('/recommend', payload),
  similar: (programId, k = 6) =>
    api.get(`/recommend/similar/${encodeURIComponent(programId)}?k=${k}`),
};

export const bookmarks = {
  list: () => api.get('/bookmarks'),
  add: (programId, extras = {}) => api.post('/bookmarks', { programId, ...extras }),
  remove: (programId) => api.delete(`/bookmarks/${encodeURIComponent(programId)}`),
};

export const reminders = {
  list: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value) query.append(key, String(value));
    });
    const suffix = query.toString();
    return api.get(`/reminders${suffix ? `?${suffix}` : ''}`);
  },
};

export const system = {
  health: () => api.get('/health', { auth: false, timeoutMs: 6000 }),
};
