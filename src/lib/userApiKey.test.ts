/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  USER_API_KEY_STORAGE_KEY,
  clearUserApiKey,
  getUserApiKey,
  hasUserApiKey,
  isValidUserApiKey,
  sanitizeUserApiKey,
  saveUserApiKey,
} from './userApiKey.ts';

function installFakeStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  return map;
}

const VALID_KEY = 'AIzaSyD-1234567890abcdefghijklmnopqrstuv';

test('sanitize and validate user-pasted Gemini keys', () => {
  assert.equal(sanitizeUserApiKey(`  "AIza ab c"  `), 'AIzaabc');
  assert.equal(sanitizeUserApiKey(undefined), '');
  assert.equal(isValidUserApiKey(VALID_KEY), true);
  assert.equal(isValidUserApiKey('too-short'), false);
  assert.equal(isValidUserApiKey(`${VALID_KEY}$$$`), false);
  assert.equal(isValidUserApiKey(`${'A'.repeat(300)}`), false);
});

test('save, read, and clear the browser-stored key', () => {
  const map = installFakeStorage();
  assert.equal(getUserApiKey(), '');
  assert.equal(hasUserApiKey(), false);

  assert.equal(saveUserApiKey('bad key'), '');
  assert.equal(map.size, 0);

  assert.equal(saveUserApiKey(` ${VALID_KEY}\n`), VALID_KEY);
  assert.equal(map.get(USER_API_KEY_STORAGE_KEY), VALID_KEY);
  assert.equal(getUserApiKey(), VALID_KEY);
  assert.equal(hasUserApiKey(), true);

  clearUserApiKey();
  assert.equal(getUserApiKey(), '');
  assert.equal(hasUserApiKey(), false);
});

test('storage blocked or unavailable never throws', () => {
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    },
  };
  assert.equal(getUserApiKey(), '');
  assert.equal(saveUserApiKey(VALID_KEY), VALID_KEY);
  assert.doesNotThrow(() => clearUserApiKey());

  delete (globalThis as Record<string, unknown>).window;
  assert.equal(getUserApiKey(), '');
});
