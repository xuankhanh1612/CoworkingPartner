/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Formatting helpers and Markdown recap export.

import { sanitizeHttpUrl } from './grounding.js';
import { formatMessage, getTranslations } from './i18n.js';

export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationMinutes(totalSeconds, language) {
  const t = getTranslations(language);
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe < 60) return t.durationLtOneMin;
  const mins = Math.round(safe / 60);
  return formatMessage(t.durationMin, { count: mins });
}

export function formatRecapMeta(focusLabel, durationSec, pinCount, language) {
  const t = getTranslations(language);
  const pinsText =
    pinCount === 1
      ? t.snapshotSingle
      : formatMessage(t.snapshotPlural, { count: pinCount });
  return `${focusLabel} · ${formatDurationMinutes(durationSec, language)} · ${pinsText}`;
}

export function buildRecapMarkdown({ focusLabel, durationSec, takeaways, sources, pins, language, speakerNames }) {
  const t = getTranslations(language);
  const safeTakeaways = Array.isArray(takeaways) ? takeaways.filter((item) => typeof item === 'string' && item.trim()) : [];
  const safeSources = Array.isArray(sources) ? sources : [];
  const safePins = Array.isArray(pins) ? pins : [];

  const lines = [
    `# ${t.sessionRecap}`,
    '',
    formatRecapMeta(focusLabel || t.focusDesign, durationSec || 0, safePins.length, language),
    '',
    `## ${t.takeaways}`,
    '',
  ];

  if (safeTakeaways.length > 0) {
    for (const item of safeTakeaways) {
      lines.push(`- ${item.trim()}`);
    }
  } else {
    lines.push(t.noTakeaways);
  }

  lines.push('', `## ${t.sourcesLabel}`, '');
  if (safeSources.length > 0) {
    for (const src of safeSources) {
      const safeUrl = sanitizeHttpUrl(src.uri);
      if (!safeUrl) continue;
      const label = (src.domain || src.title || safeUrl).replace(/[\[\]]/g, '');
      const queryPart = src.query ? ` ("${src.query.trim()}")` : '';
      lines.push(`- [${label}](${safeUrl})${queryPart}`);
    }
  } else {
    lines.push(t.noSearches);
  }

  lines.push('', `## ${t.savedSnapshots}`, '');
  if (safePins.length > 0) {
    safePins.forEach((pin, idx) => {
      const stamp = formatClock(pin.timestampSec || 0);
      lines.push(`### ${t.snapshotHeading} ${idx + 1} (${stamp})`);
      const captions = Array.isArray(pin.captions) ? pin.captions : [];
      if (captions.length > 0) {
        for (const cap of captions) {
          const speaker = cap.speaker === 'gemini'
            ? speakerNames?.gemini || t.speakerGemini
            : speakerNames?.you || t.speakerYou;
          lines.push(`- **${speaker}:** ${String(cap.text || '').trim()}`);
        }
      } else {
        lines.push(`- ${t.snapshotWithoutCaptions}`);
      }
      lines.push('');
    });
  } else {
    lines.push(t.noSnapshots);
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
