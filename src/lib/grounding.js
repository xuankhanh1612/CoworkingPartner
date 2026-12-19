/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Grounding metadata extraction, URL sanitization, and deduplication.

const REDIRECT_HOSTS = new Set([
  'vertexaisearch.cloud.google.com',
  'grounding.googleapis.com',
]);

export function sanitizeHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatSourceLabel(safeUrl, explicitDomain, explicitTitle) {
  const cleanDomain = typeof explicitDomain === 'string' ? explicitDomain.trim().replace(/^www\./, '') : '';
  const cleanTitle = typeof explicitTitle === 'string' ? explicitTitle.trim() : '';

  try {
    const parsed = new URL(safeUrl);
    const hostname = parsed.hostname.replace(/^www\./, '');
    const isRedirect = REDIRECT_HOSTS.has(hostname);

    if (!isRedirect) {
      const path = parsed.pathname.replace(/\/+$/, '');
      if (path && path !== '/') {
        const compact = `${hostname}${path}`;
        if (compact.length <= 36) return compact;
        const firstSeg = path.split('/').filter(Boolean)[0] || '';
        const shorter = firstSeg ? `${hostname}/${firstSeg}` : hostname;
        return shorter.length <= 36 ? `${shorter}/…` : `${hostname}/…`;
      }
      return hostname;
    }

    if (cleanDomain && !REDIRECT_HOSTS.has(cleanDomain)) {
      return cleanDomain;
    }
    if (cleanTitle) {
      return cleanTitle.length > 36 ? `${cleanTitle.slice(0, 35)}…` : cleanTitle;
    }
    return hostname;
  } catch {
    return cleanDomain || cleanTitle || 'Source';
  }
}

export function extractGroundingSources(groundingMetadata) {
  if (!groundingMetadata || typeof groundingMetadata !== 'object') {
    return { queries: [], sources: [] };
  }

  const rawQueries = Array.isArray(groundingMetadata.webSearchQueries)
    ? groundingMetadata.webSearchQueries
    : [];

  const queries = [];
  const seenQueries = new Set();
  for (const q of rawQueries) {
    if (typeof q !== 'string') continue;
    const cleaned = q.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seenQueries.has(key)) continue;
    seenQueries.add(key);
    queries.push(cleaned);
  }

  const primaryQuery = queries[0] || '';
  const chunks = Array.isArray(groundingMetadata.groundingChunks)
    ? groundingMetadata.groundingChunks
    : [];

  const sources = [];
  const seenUris = new Set();
  const seenLabels = new Set();

  for (const chunk of chunks) {
    const web = chunk?.web;
    if (!web || typeof web !== 'object') continue;
    const uri = sanitizeHttpUrl(web.uri);
    if (!uri) continue;

    const normalizedUri = uri.replace(/\/$/, '');
    if (seenUris.has(normalizedUri)) continue;

    const title = typeof web.title === 'string' ? web.title.trim() : '';
    const rawDomain = typeof web.domain === 'string' ? web.domain.trim() : '';
    const displayLabel = formatSourceLabel(uri, rawDomain, title);
    const labelKey = displayLabel.toLowerCase();

    if (seenLabels.has(labelKey)) continue;
    seenUris.add(normalizedUri);
    seenLabels.add(labelKey);

    sources.push({
      uri,
      title: title || displayLabel,
      domain: displayLabel,
      query: primaryQuery,
    });
  }

  return { queries, sources };
}

export function mergeSessionSources(existing, incoming) {
  const result = [];
  const seenUris = new Set();
  const seenDomains = new Set();

  for (const item of [...(existing || []), ...(incoming || [])]) {
    const uri = sanitizeHttpUrl(item?.uri);
    if (!uri) continue;
    const normUri = uri.replace(/\/$/, '');
    const domain = String(item.domain || formatSourceLabel(uri, '', item.title || '')).trim();
    const domainKey = domain.toLowerCase();

    if (seenUris.has(normUri) || seenDomains.has(domainKey)) continue;
    seenUris.add(normUri);
    seenDomains.add(domainKey);

    result.push({
      uri,
      title: String(item.title || domain).trim(),
      domain,
      query: String(item.query || '').trim(),
    });
  }

  return result;
}
