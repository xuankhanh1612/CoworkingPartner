/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Optional user-supplied Gemini API key, stored only in this browser's
// localStorage. Absence of a key keeps the app on keyless Free AI.

export const USER_API_KEY_STORAGE_KEY = 'coworking_partner_gemini_api_key_v1';

const MIN_KEY_LENGTH = 20;
const MAX_KEY_LENGTH = 200;
const KEY_CHARSET_RE = /^[A-Za-z0-9._-]+$/;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Trims, drops wrapping quotes, and removes whitespace pasted around a key. */
export function sanitizeUserApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/\s+/g, '');
}

export function isValidUserApiKey(raw: unknown): boolean {
  const key = sanitizeUserApiKey(raw);
  return (
    key.length >= MIN_KEY_LENGTH &&
    key.length <= MAX_KEY_LENGTH &&
    KEY_CHARSET_RE.test(key)
  );
}

/** Returns the stored key, or an empty string when none/invalid. */
export function getUserApiKey(): string {
  const store = storage();
  if (!store) return '';
  try {
    const value = sanitizeUserApiKey(store.getItem(USER_API_KEY_STORAGE_KEY));
    return isValidUserApiKey(value) ? value : '';
  } catch {
    return '';
  }
}

export function hasUserApiKey(): boolean {
  return getUserApiKey().length > 0;
}

/** Persists a sanitized key; returns the stored key or '' when invalid. */
export function saveUserApiKey(raw: string): string {
  const key = sanitizeUserApiKey(raw);
  if (!isValidUserApiKey(key)) return '';
  try {
    storage()?.setItem(USER_API_KEY_STORAGE_KEY, key);
  } catch {
    // Storage blocked: the key still works for this tab via the caller's state.
  }
  return key;
}

export function clearUserApiKey(): void {
  try {
    storage()?.removeItem(USER_API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
