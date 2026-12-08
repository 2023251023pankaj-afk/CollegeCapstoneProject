import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_API_BASE_URL, STORAGE_KEYS } from '../config';

/**
 * Small fetch wrapper: base URL, bearer token, timeout, and errors that always
 * arrive as an ApiError with a message worth showing to a student.
 */

let baseUrl = DEFAULT_API_BASE_URL;
let authToken = null;

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }

  get isAuthError() {
    return this.status === 401;
  }

  get isNetworkError() {
    return this.status === 0;
  }
}

export function setAuthToken(token) {
  authToken = token || null;
}

export function getBaseUrl() {
  return baseUrl;
}

export async function setBaseUrl(url) {
  baseUrl = (url || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  await AsyncStorage.setItem(STORAGE_KEYS.apiBaseUrl, baseUrl);
}

/** Restore a base URL the student set previously (physical-device demos). */
export async function hydrateBaseUrl() {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEYS.apiBaseUrl);
    if (stored) baseUrl = stored;
  } catch {
    /* fall back to the platform default */
  }
  return baseUrl;
}

async function request(path, { method = 'GET', body, timeoutMs = 15000, auth = true } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (auth && authToken) headers.Authorization = `Bearer ${authToken}`;

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = error.name === 'AbortError';
    throw new ApiError(
      timedOut
        ? 'The server took too long to respond.'
        : `Cannot reach the server at ${baseUrl}. Check that it is running and that this device can see it.`,
      0,
      { cause: error.message }
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new ApiError('The server sent a response the app could not read.', response.status);
    }
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error || `Request failed (${response.status})`,
      response.status,
      payload?.details
    );
  }
  return payload;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};
