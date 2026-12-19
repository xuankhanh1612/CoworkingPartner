/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
export interface GroundingSource {
  uri: string;
  title: string;
  domain: string;
  query: string;
}

export interface GroundingResult {
  queries: string[];
  sources: GroundingSource[];
}

export function sanitizeHttpUrl(raw: unknown): string | null;
export function formatSourceLabel(
  safeUrl: string,
  explicitDomain?: string,
  explicitTitle?: string
): string;
export function extractGroundingSources(groundingMetadata: unknown): GroundingResult;
export function mergeSessionSources(
  existing: GroundingSource[],
  incoming: GroundingSource[]
): GroundingSource[];
