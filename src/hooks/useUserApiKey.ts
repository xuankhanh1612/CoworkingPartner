/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// React binding over the optional browser-stored Gemini API key.

import { useCallback, useEffect, useState } from 'react';
import {
  clearUserApiKey,
  getUserApiKey,
  isValidUserApiKey,
  saveUserApiKey,
} from '../lib/userApiKey.ts';

export interface UserApiKeyController {
  hasKey: boolean;
  saveKey: (raw: string) => boolean;
  clearKey: () => void;
}

export interface UseUserApiKeyOptions {
  disabled?: boolean;
  initialHasKey?: boolean;
}

export function useUserApiKey(options: UseUserApiKeyOptions = {}): UserApiKeyController {
  const { disabled = false, initialHasKey } = options;
  const [storedKey, setStoredKey] = useState<string>(() =>
    disabled ? '' : getUserApiKey(),
  );

  useEffect(() => {
    if (disabled) return;
    const sync = () => setStoredKey(getUserApiKey());
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, [disabled]);

  const saveKey = useCallback(
    (raw: string) => {
      if (disabled) return isValidUserApiKey(raw);
      const stored = saveUserApiKey(raw);
      if (!stored) return false;
      setStoredKey(stored);
      return true;
    },
    [disabled],
  );

  const clearKey = useCallback(() => {
    if (disabled) return;
    clearUserApiKey();
    setStoredKey('');
  }, [disabled]);

  const hasKey = disabled ? Boolean(initialHasKey) : storedKey.length > 0;
  return { hasKey, saveKey, clearKey };
}
