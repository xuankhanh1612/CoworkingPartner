/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// AI Studio Native Key Picker integration hook with StrictMode/HMR-safe singleton guards,
// automatic unlock via 450ms polling + focus/visibilitychange listeners, and non-AI Studio fallback.

import { useCallback, useEffect, useState } from 'react';
import { isApiKeyError } from './apiKeyError.js';

export { isApiKeyError };

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey?: () => Promise<boolean>;
      openSelectKey?: () => Promise<void>;
    };
  }
}

const AUTO_OPEN_STORAGE_KEY = 'coworking_partner_ais_key_picker_auto_opened';
const PICKER_COOLDOWN_MS = 1500;
const POLL_INTERVAL_MS = 450;
const MAX_KEY_POLLS = 240;

// Module-level singleton guards so StrictMode double-mounts or HMR never duplicate checks.
let initialCheckDone = false;
let initialCheckValue = false;
let lastPickerOpenedAt = 0;
let inFlightHasKeyCheck: Promise<boolean> | null = null;

const SHOWCASE_RUN_APP_HOST_RE = /^[a-z0-9-]+-853813963450\.[a-z0-9-]+\.run\.app$/;

export function isAiStudioEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  if (SHOWCASE_RUN_APP_HOST_RE.test(window.location.hostname.toLowerCase())) {
    return false;
  }
  return (
    typeof window.aistudio?.hasSelectedApiKey === 'function' &&
    typeof window.aistudio?.openSelectKey === 'function'
  );
}

export function canOpenKeyPicker(): boolean {
  return (
    isAiStudioEnvironment() &&
    typeof window !== 'undefined' &&
    typeof window.aistudio?.openSelectKey === 'function'
  );
}

function clearAutoOpenFlag(): void {
  try {
    window.sessionStorage.removeItem(AUTO_OPEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

async function queryHasSelectedApiKey(): Promise<boolean> {
  if (!isAiStudioEnvironment()) return false;
  if (inFlightHasKeyCheck) return inFlightHasKeyCheck;

  inFlightHasKeyCheck = (async () => {
    try {
      return Boolean(await window.aistudio!.hasSelectedApiKey!());
    } catch {
      return false;
    } finally {
      inFlightHasKeyCheck = null;
    }
  })();

  return inFlightHasKeyCheck;
}

export interface UseAiStudioKeyOptions {
  disabled?: boolean;
  initialHasKey?: boolean | null;
}

export interface UseAiStudioKeyResult {
  isAiStudioHost: boolean;
  hasKey: boolean | null;
  setHasKey: React.Dispatch<React.SetStateAction<boolean | null>>;
  keyError: string | null;
  setKeyError: React.Dispatch<React.SetStateAction<string | null>>;
  clearKeyError: () => void;
  openKeyPicker: (force?: boolean) => Promise<boolean>;
}

export function useAiStudioKey(options: UseAiStudioKeyOptions = {}): UseAiStudioKeyResult {
  const { disabled = false, initialHasKey = null } = options;
  const [isAiStudioHost] = useState<boolean>(() => isAiStudioEnvironment());
  const [hasKey, setHasKey] = useState<boolean | null>(() => {
    if (disabled) return initialHasKey;
    if (isAiStudioEnvironment() && initialCheckDone) return initialCheckValue;
    return initialHasKey;
  });
  const [keyError, setKeyError] = useState<string | null>(null);

  const clearKeyError = useCallback(() => {
    setKeyError(null);
  }, []);

  // Initial key status check on mount: inside AI Studio Build check window.aistudio.hasSelectedApiKey()
  // silently (never auto-opening the picker); outside AI Studio the server proxy manages credentials.
  useEffect(() => {
    if (disabled) return;
    if (initialHasKey !== null) return;
    if (!isAiStudioHost) {
      setHasKey(true);
      return;
    }
    let active = true;
    void queryHasSelectedApiKey().then((linked) => {
      if (!active) return;
      initialCheckDone = true;
      initialCheckValue = linked;
      setHasKey(linked);
    });
    return () => {
      active = false;
    };
  }, [disabled, initialHasKey, isAiStudioHost]);

  // Auto-unlock while in AI Studio and key is not yet selected
  useEffect(() => {
    if (disabled || !isAiStudioHost || hasKey !== false) return;
    let active = true;
    let pollCount = 0;

    const checkAndUnlock = async () => {
      if (!active) return;
      const linked = await queryHasSelectedApiKey();
      if (!active) return;
      if (linked) {
        initialCheckDone = true;
        initialCheckValue = true;
        clearAutoOpenFlag();
        setHasKey(true);
        setKeyError(null);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (pollCount >= MAX_KEY_POLLS) return;
      pollCount++;
      void checkAndUnlock();
    }, POLL_INTERVAL_MS);

    const handleWakeCheck = () => {
      if (document.visibilityState === 'hidden') return;
      pollCount = 0;
      void checkAndUnlock();
    };

    window.addEventListener('focus', handleWakeCheck);
    document.addEventListener('visibilitychange', handleWakeCheck);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleWakeCheck);
      document.removeEventListener('visibilitychange', handleWakeCheck);
    };
  }, [disabled, isAiStudioHost, hasKey]);

  const openKeyPicker = useCallback(async (force = false): Promise<boolean> => {
    if (!canOpenKeyPicker()) return false;
    const openSelectKey = window.aistudio!.openSelectKey!;

    const now = Date.now();
    if (now - lastPickerOpenedAt < PICKER_COOLDOWN_MS) {
      return false;
    }

    if (!force && typeof window.aistudio?.hasSelectedApiKey === 'function') {
      const alreadyLinked = await Promise.resolve()
        .then(() => window.aistudio!.hasSelectedApiKey!())
        .then((result) => Boolean(result))
        .catch(() => false);
      if (alreadyLinked) {
        initialCheckDone = true;
        initialCheckValue = true;
        clearAutoOpenFlag();
        setHasKey(true);
        setKeyError(null);
        return true;
      }
    }

    lastPickerOpenedAt = Date.now();
    try {
      await openSelectKey();
    } catch {
      // Ignore host cancellation errors and verify current selection state below.
    }

    if (typeof window.aistudio?.hasSelectedApiKey === 'function') {
      const linkedAfter = await Promise.resolve()
        .then(() => window.aistudio!.hasSelectedApiKey!())
        .then((result) => Boolean(result))
        .catch(() => false);
      if (linkedAfter) {
        initialCheckDone = true;
        initialCheckValue = true;
        clearAutoOpenFlag();
        setHasKey(true);
        setKeyError(null);
      }
    }

    return true;
  }, []);

  return {
    isAiStudioHost,
    hasKey,
    setHasKey,
    keyError,
    setKeyError,
    clearKeyError,
    openKeyPicker,
  };
}
