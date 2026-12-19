/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Shared API key / auth / quota error classifier for both server.js and browser transport.

const API_KEY_ERROR_PATTERN =
  /API[_\s-]?KEY|api key|not valid|not allowed|allowlist|not configured|unauthenticated|unauthorized|permission[_\s-]?denied|permission|forbidden|quota|billing/i;

export function isApiKeyError(err, status) {
  const rawCode =
    status ?? (err && typeof err === 'object' ? err.status ?? err.statusCode ?? err.code : 0);
  const code = Number(rawCode);
  if (code === 401 || code === 403) {
    return true;
  }
  if (typeof rawCode === 'string' && /^(UNAUTHENTICATED|PERMISSION_DENIED)$/i.test(rawCode)) {
    return true;
  }

  let message = '';
  if (typeof err === 'string') {
    message = err;
  } else if (err && typeof err === 'object') {
    message = String(
      err.message ?? err.reason ?? err.error?.message ?? err.cause?.message ?? ''
    );
  }

  if (code === 1008 && (!message.trim() || API_KEY_ERROR_PATTERN.test(message))) {
    return true;
  }

  return Boolean(message && API_KEY_ERROR_PATTERN.test(message));
}
