/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import type { LanguageCode } from './languages.js';

export interface TranslationStrings {
  appName: string;
  setupSubtitleLine1: string;
  setupSubtitleLine2: string;
  setupRegionLabel: string;
  addApiKey: string;
  apiKey: string;
  changeApiKey: string;
  workspaceFocusLabel: string;
  focusDesign: string;
  focusSlides: string;
  focusBrainstorm: string;
  groundWithSearch: string;
  micBlockedBanner: string;
  desktopOnlyScreenNote: string;
  noScreenSharedNote: string;
  shareScreen: string;
  chooseScreen: string;
  shareMicOnly: string;
  selectingScreen: string;
  allowingMic: string;
  starting: string;
  privacyDisclaimer: string;
  modelCaptionPrefix: string;
  searchOnShort: string;
  reconnecting: string;
  connectionLostDefault: string;
  reconnect: string;
  liveRegionLabel: string;
  sessionControlsLabel: string;
  groundedSourcesLabel: string;
  sourcesLabel: string;
  mute: string;
  unmute: string;
  switchWindow: string;
  saveSnapshot: string;
  saveSnapshotCount: string;
  savedToRecapCount: string;
  saveSnapshotTitle: string;
  saveSnapshotAria: string;
  popOut: string;
  endSession: string;
  pipPlaceholder: string;
  bringBack: string;
  audioPausedDisconnected: string;
  voiceActivityMeter: string;
  sessionDisconnected: string;
  captionsEmpty: string;
  speakerGemini: string;
  speakerYou: string;
  speakerReady: string;
  speakerDisconnected: string;
  recapRegionLabel: string;
  sessionRecap: string;
  copyTakeaways: string;
  copied: string;
  postProcessedBy: string;
  savedSnapshots: string;
  noSnapshots: string;
  noSearches: string;
  takeaways: string;
  generatingTakeaways: string;
  noTakeaways: string;
  retry: string;
  newSession: string;
  downloadNotes: string;
  downloadImage: string;
  close: string;
  openSnapshotAria: string;
  snapshotWithoutCaptions: string;
  snapshotHeading: string;
  durationLtOneMin: string;
  durationMin: string;
  snapshotSingle: string;
  snapshotPlural: string;
  keyConnected: string;
  keyMissing: string;
  keyModalTitleConnected: string;
  keyModalTitleMissing: string;
  keyModalCloseAria: string;
  keyModalBodyPrefix: string;
  keyModalBodyKey: string;
  keyModalBodyProject: string;
  keyModalBodyBilling: string;
  keyModalBodyAccess: string;
  keyModalBodyLive: string;
  keyModalBodyLiveDesc: string;
  keyModalBodyRecapDesc: string;
  keyModalHint: string;
  keyModalStandalonePrefix: string;
  keyModalStandaloneIn: string;
  keyModalStandaloneSecrets: string;
  keyModalStandaloneOr: string;
  selectApiKey: string;
  recapKeyErrorPicker: string;
  recapKeyErrorSelected: string;
  recapGenericError: string;
  recapTimeoutError: string;
  recapNetworkError: string;
  languageLabel: string;
  languageMenuTitle: string;
  languageCountLabel: string;
  languageSearchPlaceholder: string;
  languageNoResults: string;
  languageToggleAria: string;
}

export const TRANSLATIONS: Record<LanguageCode, TranslationStrings>;
export function getTranslations(languageCode?: string): TranslationStrings;
export function formatMessage(
  template: string,
  vars?: Record<string, string | number>
): string;
