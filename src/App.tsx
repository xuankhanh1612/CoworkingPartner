/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Keyless Free AI Co-working Partner with Dual Avatars (You + AI Partner Aka/Midori/VRM/Miko)
// and full 24-language UI + RTL + speech + recap support. Zero AI API key required.

import type { LiveExpression } from 'mesh-avatar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canShareScreen,
  captureJpegFrame,
  captureSharedScreen,
  requestScreenStream,
  stopMediaStream,
} from './audio/screenCapture.ts';
import {
  loadAvatarBg,
  loadAvatarLighting,
  saveAvatarBg,
  saveAvatarLighting,
} from './avatar/settings.ts';
import { UserVoiceLevelCapture } from './avatar/media.ts';
import { ApiKeyModal } from './components/ApiKeyModal.tsx';
import type { AvatarStudioConfig } from './components/AvatarStudio.tsx';
import { CoCreatorPanel, type LiveSyncStatus } from './components/CoCreatorPanel.tsx';
import { CoWorkingIcon } from './components/Icons.tsx';
import { LanguageToggle } from './components/LanguageToggle.tsx';
import { LiveStage } from './components/LiveStage.tsx';
import type { PartnerAvatarSource } from './components/PartnerAvatar.tsx';
import { MarkMomentButton } from './components/MarkMomentButton.tsx';
import { PipHud } from './components/PipHud.tsx';
import { PostStage } from './components/PostStage.tsx';
import { ScreenVisionStatus } from './components/ScreenVisionStatus.tsx';
import { SetupStage } from './components/SetupStage.tsx';
import { getTranslationCatalog } from './lib/avatarI18n.ts';
import {
  appendCoCreatorChatTurn,
  buildCoCreatorPartnerContext,
  type CoCreatorChatTurn,
} from './lib/coCreator.ts';
import {
  announceCompletedSpeakerRow,
  appendCaption,
  createCaptionState,
  getFullTranscript,
  getRecentCaptionPair,
  getVisibleRows,
  type CaptionState,
  type TranscriptEntry,
} from './lib/captions.js';
import {
  buildGreetingLine,
  buildPartnerSystemPrompt,
  freeAiChatReply,
  generateFreeRecap,
  type FreeAiTurn,
} from './lib/freeAi.ts';
import {
  BRIEF_REPLY_MAX_TOKENS,
  buildBriefCommandHint,
  captureBriefBase,
  splitBriefProposal,
  type BriefProposal,
} from './lib/briefProposal.ts';
import { dropLatestUserRow, dropLatestUserTurns } from './lib/chatCorrection.ts';
import { removePartnerEcho, splitWords } from './lib/echoGuard.ts';
import {
  FreeSpeechRecognizer,
  FreeVoiceSpeaker,
  isSpeechRecognitionSupported,
} from './lib/freeSpeech.ts';
import {
  buildHearingNote,
  buildRepeatQuestion,
  isHesitation,
  judgeHearing,
} from './lib/hearing.ts';
import { getLanguageInfo, normalizeLanguage, type LanguageCode } from './lib/languages.js';
import { toSpokenText } from './lib/spokenText.ts';
import {
  createUtteranceAssembler,
  type Utterance,
  type UtteranceAssembler,
} from './lib/utterance.ts';
import type { ProjectsController } from './hooks/useProjects.ts';
import {
  buildProject,
  deriveProjectName,
  getProject,
  patchProject,
  type CoCreatorProjectState,
  type ProjectPin,
  type ProjectRecord,
  type SpeakerNames,
} from './lib/projectsDb.ts';
import { createSaveQueue, hasGeneratedName, hasProjectChanges } from './lib/projectSync.ts';
import { canSendScreen, loadSendScreen, saveSendScreen } from './lib/screenVision.ts';
import { getScreenVisionStrings } from './lib/screenVisionI18n.ts';
import { createMarker, readMarkers, type SessionMarker } from './lib/sessionTimeline.ts';
import { getUserApiKey } from './lib/userApiKey.ts';
import { useProjects } from './hooks/useProjects.ts';
import { useUserApiKey } from './hooks/useUserApiKey.ts';
import { formatClock, type PinnedFrame } from './lib/recapMarkdown.js';
import {
  DEFAULT_FOCUS,
  getFocusMode,
  type FocusId,
} from './lib/voices.js';
import {
  buildQaCaptions,
  buildQaPins,
  QA_GEMINI_RULER_LEVELS,
  QA_MINI_RULER_LEVELS,
  QA_SOURCES,
  QA_TAKEAWAYS,
  QA_USER_RULER_LEVELS,
  readQaMode,
} from './qaFixtures.ts';

type Stage = 'setup' | 'live' | 'post';

interface RecapInput {
  /** The project this recap belongs to, even if another one is opened meanwhile. */
  projectId: string;
  focus: FocusId;
  transcript: TranscriptEntry[];
  speakerNames?: SpeakerNames;
}

const LANGUAGE_STORAGE_KEY = 'coworking-partner-lang';
/** The partner stops talking once this many words of the user are heard. */
const INTERRUPT_WORDS = 4;

function readInitialLanguage(): LanguageCode {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramLang = params.get('lang');
    if (paramLang) {
      return normalizeLanguage(paramLang);
    }
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved) {
      return normalizeLanguage(saved);
    }
  } catch {
    // Ignore storage/URL errors.
  }
  // Speech is recognised in this language, so a first visit follows the browser.
  return normalizeLanguage(navigator.language);
}

function createEphemeralProjectId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function toProjectPins(pins: PinnedFrame[]): ProjectPin[] {
  return pins.map((pin) => ({
    id: pin.id,
    imageUrl: pin.imageUrl,
    timestampSec: pin.timestampSec,
    captions: pin.captions.map((cap) => ({ speaker: cap.speaker, text: cap.text })),
  }));
}

export function App() {
  const qaMode = useMemo(() => readQaMode(), []);
  const initialLang = useMemo(() => readInitialLanguage(), []);

  if (qaMode === 'pip-hud') {
    const qaCap = buildQaCaptions();
    const qaCatalog = getTranslationCatalog(initialLang);
    return (
      <div className="pip-standalone-shell">
        <PipHud
          t={qaCatalog}
          language={initialLang}
          activeSpeaker="gemini"
          elapsedSec={760}
          rows={getVisibleRows(qaCap)}
          announcements={qaCap.completedAnnouncements}
          muted={false}
          hasScreen
          onToggleMute={() => {}}
          onPinFrame={() => {}}
          onEnd={() => {}}
          qaMiniLevels={QA_MINI_RULER_LEVELS}
        />
      </div>
    );
  }

  return <WorkspaceApp qaMode={qaMode} initialLanguage={initialLang} />;
}

function WorkspaceApp({
  qaMode,
  initialLanguage,
}: {
  qaMode: ReturnType<typeof readQaMode>;
  initialLanguage: LanguageCode;
}) {
  const initialStage: Stage =
    qaMode === 'live' || qaMode === 'live-pip' || qaMode === 'mobile-live'
      ? 'live'
      : qaMode === 'post' || qaMode === 'post-empty' || qaMode === 'post-loading'
        ? 'post'
        : 'setup';

  const [stage, setStage] = useState<Stage>(initialStage);
  const [stageExiting, setStageExiting] = useState(false);
  const [headerScrolled, setHeaderScrolled] = useState(false);

  // Optional smarter AI: a user-pasted Gemini key kept only in this browser.
  // Without a key the app stays on keyless Free AI.
  const { hasKey: hasApiKey, saveKey: saveApiKey, clearKey: removeApiKey } = useUserApiKey({
    disabled: Boolean(qaMode),
    initialHasKey: false,
  });
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(qaMode === 'missing-key-modal');

  // 24-language preference + RTL direction sync
  const [language, setLanguageState] = useState<LanguageCode>(initialLanguage);
  const t = useMemo(() => getTranslationCatalog(language), [language]);
  const languageRef = useRef<LanguageCode>(language);
  languageRef.current = language;

  const setLanguage = useCallback((next: LanguageCode) => {
    const normalized = normalizeLanguage(next);
    setLanguageState(normalized);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors.
    }
    recognizerRef.current?.setLanguage(normalized);
  }, []);

  useEffect(() => {
    const info = getLanguageInfo(language);
    document.documentElement.lang = info.code;
    document.documentElement.dir = info.dir;
    document.title = t.appName;
  }, [language, t.appName]);

  // Avatar 1 (You — camera-tracked)
  const [avatarConfig, setAvatarConfig] = useState<AvatarStudioConfig>(() => ({
    source: { kind: 'male' },
    lighting: loadAvatarLighting(),
    background: loadAvatarBg(),
    fit: 'contain',
    expression: 'neutral',
    trackingOptions: {
      mirror: true,
      sensitivity: 1,
      smoothing: 0.35,
      bodyTracking: false,
      armsTracking: false,
    },
  }));

  const handleAvatarConfigChange = useCallback((patch: Partial<AvatarStudioConfig>) => {
    setAvatarConfig((prev) => {
      const next = { ...prev, ...patch };
      if (patch.lighting) saveAvatarLighting(patch.lighting);
      if (patch.background !== undefined) saveAvatarBg(patch.background);
      return next;
    });
  }, []);

  // Independent on/off toggles for each avatar
  const [userAvatarEnabled, setUserAvatarEnabled] = useState(true);
  const [partnerAvatarEnabled, setPartnerAvatarEnabled] = useState(true);

  // Avatar 2 (Partner — Miko default, switchable to Aka / Midori / VRM / custom file)
  const [partnerSource, setPartnerSource] = useState<PartnerAvatarSource>({ kind: 'classic' });
  const [partnerExpression, setPartnerExpression] = useState<LiveExpression>('smile');
  const [partnerSpeaking, setPartnerSpeaking] = useState(false);
  const [partnerThinking, setPartnerThinking] = useState(false);
  const [partnerCaption, setPartnerCaption] = useState('');
  const [hasPartnerReplay, setHasPartnerReplay] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const voiceReplyRef = useRef(voiceReplyEnabled);
  voiceReplyRef.current = voiceReplyEnabled;

  // Session setup state
  const [focus, setFocus] = useState<FocusId>(DEFAULT_FOCUS);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const focusLabelRef = useRef('');
  const [micBlocked, setMicBlocked] = useState(qaMode === 'mic-blocked');
  const [pickerCancelled, setPickerCancelled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startingMode, setStartingMode] = useState<'screen' | 'mic' | null>(null);
  const [screenShareSupported, setScreenShareSupported] = useState(() => canShareScreen());

  // Live session state
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [hasScreen, setHasScreen] = useState(() => {
    if (qaMode === 'mobile-live') return false;
    if (qaMode === 'live' || qaMode === 'live-pip') return true;
    return false;
  });
  const hasScreenRef = useRef(hasScreen);
  hasScreenRef.current = hasScreen;
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const [speechListening, setSpeechListening] = useState(false);
  const [speechInterim, setSpeechInterim] = useState('');
  const speechInterimRef = useRef(speechInterim);
  speechInterimRef.current = speechInterim;
  const [speechSupported] = useState(() => isSpeechRecognitionSupported());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(() => {
    if (qaMode === 'live' || qaMode === 'live-pip' || qaMode === 'mobile-live') return 760;
    if (qaMode === 'post' || qaMode === 'post-empty' || qaMode === 'post-loading') return 840;
    return 0;
  });
  const elapsedSecRef = useRef(elapsedSec);
  elapsedSecRef.current = elapsedSec;
  const [cropFlash, setCropFlash] = useState(qaMode === 'live');
  const [videoFading, setVideoFading] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<'gemini' | 'you' | 'quiet'>(
    qaMode === 'live' || qaMode === 'mobile-live' ? 'gemini' : 'quiet',
  );

  // Captions, pins, takeaways
  const [captionState, setCaptionState] = useState<CaptionState>(() => {
    if (qaMode === 'live' || qaMode === 'live-pip' || qaMode === 'mobile-live') {
      return buildQaCaptions();
    }
    return createCaptionState();
  });
  const captionStateRef = useRef(captionState);
  captionStateRef.current = captionState;
  const [pins, setPins] = useState<PinnedFrame[]>(() => {
    if (qaMode === 'post') return buildQaPins();
    if (qaMode === 'live') return buildQaPins().slice(0, 2);
    return [];
  });
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const [markers, setMarkers] = useState<SessionMarker[]>([]);
  const markersRef = useRef(markers);
  markersRef.current = markers;
  // Whether each message may carry an image of the shared screen to Google.
  const [sendScreenEnabled, setSendScreenEnabled] = useState(loadSendScreen);
  const sendScreenRef = useRef(sendScreenEnabled);
  sendScreenRef.current = sendScreenEnabled;
  const [screenAttached, setScreenAttached] = useState(false);
  const [takeaways, setTakeaways] = useState<string[]>(() =>
    qaMode === 'post' ? QA_TAKEAWAYS : [],
  );
  const [recapLoading, setRecapLoading] = useState(qaMode === 'post-loading');
  const [recapError, setRecapError] = useState<string | null>(null);

  // Transcript of the session on the recap page; edits are saved to its project.
  const [sessionTranscript, setSessionTranscript] = useState<TranscriptEntry[]>(() =>
    qaMode === 'post' ? getFullTranscript(buildQaCaptions()) : [],
  );
  const sessionTranscriptRef = useRef(sessionTranscript);
  sessionTranscriptRef.current = sessionTranscript;
  const [speakerNames, setSpeakerNames] = useState<SpeakerNames>({});
  const speakerNamesRef = useRef(speakerNames);
  speakerNamesRef.current = speakerNames;

  // Projects: one project per work session, persisted in IndexedDB under the
  // device's anonymous guest id, with the Co-Creator working state attached.
  const projects = useProjects();
  const createProjectRow = projects.createProject;
  const projectsOwnerId = projects.ownerId;
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const activeProjectRef = useRef<ProjectRecord | null>(null);
  activeProjectRef.current = activeProject;
  const cocreatorStateRef = useRef<CoCreatorProjectState | null>(null);
  // One Co-Creator panel stays mounted across setup, live and recap, so nothing
  // typed, answered or still being generated is lost between them. A new `key`
  // loads another project or starts clean.
  const [panelSeed, setPanelSeed] = useState<{ key: number; state: CoCreatorProjectState | null }>({
    key: 0,
    state: null,
  });
  const panelKeyRef = useRef(panelSeed.key);
  panelKeyRef.current = panelSeed.key;
  // A brief change suggested by Miko; the panel applies it only on the user's click.
  const [briefProposal, setBriefProposal] = useState<BriefProposal | null>(null);
  const clearBriefProposal = useCallback(() => setBriefProposal(null), []);
  const projectIdRef = useRef<string>(createEphemeralProjectId());
  // Set while a session is live: its transcript and snapshots are saved as it runs.
  const liveProjectIdRef = useRef<string | null>(null);
  const saveProjectRef = useRef<() => Promise<void>>(async () => {});
  const [saveQueue] = useState(() => createSaveQueue(() => saveProjectRef.current()));
  const [qaProjects, setQaProjects] = useState<
    Array<{ id: string; name: string; prompt: string; updatedAt: string; endedAt: string | null }>
  >([]);
  const qaProjectSeededRef = useRef(false);
  // QA previews seed a local project summary so the projects dialog has content.
  useEffect(() => {
    if (!qaMode || qaProjectSeededRef.current) return;
    if (qaMode !== 'post' && qaMode !== 'post-empty' && qaMode !== 'post-loading') return;
    qaProjectSeededRef.current = true;
    setQaProjects([
      {
        id: 'qa-project-1',
        name: 'Design review: pricing card hierarchy',
        prompt: 'Design review: pricing card hierarchy',
        updatedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
        endedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
      },
    ]);
  }, [qaMode]);

  // Mutable refs for speech, history, media
  const speakerRef = useRef<FreeVoiceSpeaker | null>(null);
  const recognizerRef = useRef<FreeSpeechRecognizer | null>(null);
  // User's own microphone RMS for the camera avatar's lip-sync (independent of the AI partner).
  const userVoiceRef = useRef<UserVoiceLevelCapture | null>(null);
  if (!userVoiceRef.current) userVoiceRef.current = new UserVoiceLevelCapture();
  const chatHistoryRef = useRef<FreeAiTurn[]>([]);
  const chatTurnSeqRef = useRef(0);
  const utteranceRef = useRef<UtteranceAssembler | null>(null);
  /** User messages since Miko last asked to repeat. */
  const turnsSinceCheckRef = useRef(Infinity);
  // Shared live-conversation thread mirrored into the Co-Creator panel below.
  const [coCreatorChat, setCoCreatorChat] = useState<CoCreatorChatTurn[]>([]);
  const chatAbortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const sessionStartMsRef = useRef<number>(Date.now());
  const mountedRef = useRef(true);
  const stageTimerRef = useRef(0);
  const switchTimerRef = useRef(0);
  const cropFlashTimerRef = useRef(0);
  const greetingTimerRef = useRef(0);
  const recapAbortRef = useRef<AbortController | null>(null);
  // Recaps still being written, by project: at most one each.
  const recapRunsRef = useRef(new Map<string, AbortController>());
  const userSpectrumRef = useRef(new Uint8Array(64));

  // Initialize free Web Speech TTS speaker once
  useEffect(() => {
    const speaker = new FreeVoiceSpeaker((isSpeaking) => {
      if (!mountedRef.current) return;
      setPartnerSpeaking(isSpeaking);
      setActiveSpeaker((prev) => (isSpeaking ? 'gemini' : prev === 'gemini' ? 'quiet' : prev));
    });
    speakerRef.current = speaker;
    return () => {
      speaker.stop();
      speakerRef.current = null;
    };
  }, []);

  const mirrorChatTurn = useCallback((role: CoCreatorChatTurn['role'], text: string) => {
    const id = `t-${Date.now()}-${chatTurnSeqRef.current++}`;
    setCoCreatorChat((prev) => appendCoCreatorChatTurn(prev, { id, role, text }));
  }, []);

  const appendPartnerMessage = useCallback(
    (reply: string, expression: LiveExpression) => {
      // Shown, stored, spoken and compared with the microphone: one same text.
      const text = toSpokenText(reply);
      if (!text) return;
      setPartnerExpression(expression);
      setPartnerCaption(text);
      setActiveSpeaker('gemini');
      setCaptionState((prev) => {
        const next = appendCaption(prev, {
          speaker: 'gemini',
          text,
          nowMs: Date.now(),
          sessionStartMs: sessionStartMsRef.current,
        });
        return announceCompletedSpeakerRow(next, 'gemini');
      });
      chatHistoryRef.current = [
        ...chatHistoryRef.current.slice(-12),
        { role: 'assistant', text },
      ];
      mirrorChatTurn('assistant', text);
      if (voiceReplyRef.current && speakerRef.current) {
        setHasPartnerReplay(true);
        void speakerRef.current.speak(text, languageRef.current);
      }
    },
    [mirrorChatTurn],
  );

  const recordUserTurn = useCallback(
    (text: string) => {
      setCaptionState((prev) => {
        const next = appendCaption(prev, {
          speaker: 'you',
          text,
          nowMs: Date.now(),
          sessionStartMs: sessionStartMsRef.current,
        });
        return announceCompletedSpeakerRow(next, 'you');
      });
      chatHistoryRef.current = [
        ...chatHistoryRef.current.slice(-12),
        { role: 'user', text },
      ];
      mirrorChatTurn('user', text);
    },
    [mirrorChatTurn],
  );

  // `heard` is given for spoken messages only; typed ones are never in doubt.
  const sendUserMessage = useCallback(
    async (rawInput: string, heard?: Utterance) => {
      const text = rawInput.trim();
      if (!text) return;
      speakerRef.current?.stop();
      chatAbortRef.current?.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      setStatusMessage(null);
      setActiveSpeaker('you');
      // Words spoken just before typing were said first.
      const waiting = utteranceRef.current?.take();
      if (waiting) {
        setSpeechInterim('');
        recordUserTurn(waiting.text);
      }
      const historySnapshot = chatHistoryRef.current;
      recordUserTurn(text);

      const verdict = heard
        ? judgeHearing({
            text,
            confidence: heard.confidence,
            language: languageRef.current,
            turnsSinceCheck: turnsSinceCheckRef.current,
          })
        : 'clear';
      turnsSinceCheckRef.current += 1;
      const repeatQuestion =
        verdict === 'ask' ? buildRepeatQuestion(text, languageRef.current) : null;
      if (verdict === 'ask') turnsSinceCheckRef.current = 0;
      if (repeatQuestion) {
        chatAbortRef.current = null;
        setPartnerThinking(false);
        appendPartnerMessage(repeatQuestion, 'neutral');
        return;
      }

      // The frame lives only in this request: it is never stored in the project.
      const maySendScreen = canSendScreen({
        hasKey: Boolean(getUserApiKey()),
        hasScreen: hasScreenRef.current,
        enabled: sendScreenRef.current,
      });
      const screenshot = maySendScreen
        ? captureSharedScreen(videoRef.current, screenStreamRef.current)
        : null;
      setScreenAttached(Boolean(screenshot));
      setPartnerThinking(true);
      try {
        // Miko reads the same brief, clarifications and advice as the
        // Co-Creator panel below so the two halves stay in sync.
        const coCreatorContext = buildCoCreatorPartnerContext(
          cocreatorStateRef.current,
          languageRef.current,
        );
        const briefBase = captureBriefBase(cocreatorStateRef.current);
        const briefScope = panelKeyRef.current;
        const background = [
          buildPartnerSystemPrompt(
            focusRef.current,
            languageRef.current,
            hasScreenRef.current,
            coCreatorContext,
          ),
          buildHearingNote(verdict),
        ].filter(Boolean).join(' ');
        const rawReply = await freeAiChatReply({
          system: background,
          extraSystem: buildBriefCommandHint(briefBase, background),
          maxOutputTokens: BRIEF_REPLY_MAX_TOKENS,
          history: historySnapshot,
          input: text,
          language: languageRef.current,
          signal: controller.signal,
          ...(screenshot ? { screenshot } : null),
        });
        if (!mountedRef.current || chatAbortRef.current !== controller) return;
        // Only the words around a proposed brief are shown, spoken and stored.
        const { reply, brief } = splitBriefProposal(rawReply, briefBase, languageRef.current);
        if (brief && briefBase) {
          setBriefProposal({
            id: `bp-${Date.now()}`,
            scope: briefScope,
            text: brief,
            base: briefBase,
          });
        }
        if (maySendScreen && !(screenshot && reply.engine === 'gemini-key')) {
          setStatusMessage(getScreenVisionStrings(languageRef.current).replyWithoutScreen);
        }
        appendPartnerMessage(reply.text, reply.expression);
      } catch (err) {
        if (!mountedRef.current || controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : '';
        const cat = getTranslationCatalog(languageRef.current);
        if (msg.startsWith('GEMINI_KEY_INVALID')) {
          removeApiKey();
          setStatusMessage(cat.keyModalVerifyInvalid);
        } else if (msg.startsWith('RATE_LIMIT:')) {
          const waitSec = Number(msg.split(':')[1]) || 30;
          setStatusMessage(cat.rateLimitHint(waitSec));
        } else {
          setStatusMessage(cat.freeAiErrorHint);
        }
      } finally {
        if (mountedRef.current && chatAbortRef.current === controller) {
          chatAbortRef.current = null;
          setPartnerThinking(false);
        }
      }
    },
    [appendPartnerMessage, recordUserTurn, removeApiKey],
  );

  // The user corrects what was misheard: the wrong words and the answer to them
  // are replaced. If something newer was said meanwhile, it is a new message.
  const handleFixHeard = useCallback(
    (rowId: number, text: string) => {
      const latest = captionStateRef.current.rows.findLast((row) => row.speaker === 'you');
      if (latest?.id === rowId) {
        setCaptionState(dropLatestUserRow);
        chatHistoryRef.current = dropLatestUserTurns(chatHistoryRef.current);
        setCoCreatorChat(dropLatestUserTurns);
      }
      void sendUserMessage(text);
    },
    [sendUserMessage],
  );

  const sendUserMessageRef = useRef(sendUserMessage);
  sendUserMessageRef.current = sendUserMessage;

  // Initialize free Web Speech STT recognizer once
  useEffect(() => {
    // With speakers on, the microphone also hears Miko: drop those words so
    // Miko never answers itself and the project below keeps only the user's.
    const withoutEcho = (heard: string, heardFrom: number) =>
      removePartnerEcho(heard, heardFrom, speakerRef.current?.getRecentLines() ?? []);
    const utterance = createUtteranceAssembler(
      (heard) => {
        if (!mountedRef.current) return;
        setSpeechInterim('');
        void sendUserMessageRef.current(heard.text, heard);
      },
      () => languageRef.current,
    );
    utteranceRef.current = utterance;
    const recognizer = new FreeSpeechRecognizer({
      onInterim: (heard, heardFrom) => {
        if (!mountedRef.current) return;
        const text = withoutEcho(heard, heardFrom);
        utterance.interim(text);
        setSpeechInterim(`${utterance.pending()} ${text}`.trim());
        if (!text) return;
        setActiveSpeaker('you');
        if (speakerRef.current?.isSpeaking() && splitWords(text).length >= INTERRUPT_WORDS) {
          speakerRef.current.stop();
        }
      },
      onFinal: (heard, heardFrom, confidence) => {
        if (!mountedRef.current) return;
        const text = withoutEcho(heard, heardFrom);
        if (text && !mutedRef.current && !isHesitation(text)) {
          // More is being said: whatever Miko was about to answer is outdated.
          speakerRef.current?.stop();
          chatAbortRef.current?.abort();
          utterance.add(text, confidence);
        }
        setSpeechInterim(utterance.pending());
      },
      onState: (listening, error) => {
        if (!mountedRef.current) return;
        setSpeechListening(listening);
        if (error === 'blocked') {
          setMicBlocked(true);
          setMuted(true);
          setStatusMessage(getTranslationCatalog(languageRef.current).micBlockedBanner);
        } else if (error === 'unsupported') {
          setStatusMessage(getTranslationCatalog(languageRef.current).speechUnsupported);
        }
      },
    });
    recognizerRef.current = recognizer;
    return () => {
      utterance.take();
      utteranceRef.current = null;
      recognizer.stop();
      recognizerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onResize = () => setScreenShareSupported(canShareScreen());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onScroll = () => setHeaderScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const transitionToStage = useCallback((next: Stage) => {
    window.clearTimeout(stageTimerRef.current);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setStage(next);
      setStageExiting(false);
      window.scrollTo(0, 0);
      return;
    }
    setStageExiting(true);
    stageTimerRef.current = window.setTimeout(() => {
      if (!mountedRef.current) return;
      setStage(next);
      setStageExiting(false);
      window.scrollTo(0, 0);
    }, 120);
  }, []);

  const triggerCropFlash = useCallback(() => {
    window.clearTimeout(cropFlashTimerRef.current);
    setCropFlash(true);
    cropFlashTimerRef.current = window.setTimeout(() => setCropFlash(false), 180);
  }, []);

  const teardownLiveMedia = useCallback(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    speakerRef.current?.stop();
    utteranceRef.current?.take();
    recognizerRef.current?.stop();
    userVoiceRef.current?.stop();
    setSpeechListening(false);
    setSpeechInterim('');
    setPartnerSpeaking(false);
    setPartnerThinking(false);
    if (screenStreamRef.current) {
      stopMediaStream(screenStreamRef.current);
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    window.clearTimeout(switchTimerRef.current);
    window.clearTimeout(cropFlashTimerRef.current);
    window.clearTimeout(greetingTimerRef.current);
    setCropFlash(false);
    setVideoFading(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(stageTimerRef.current);
      for (const run of recapRunsRef.current.values()) run.abort();
      teardownLiveMedia();
    };
  }, [teardownLiveMedia]);

  const bindScreenTrackEnd = useCallback((stream: MediaStream) => {
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return;
    videoTrack.addEventListener('ended', () => {
      if (screenStreamRef.current !== stream) return;
      screenStreamRef.current = null;
      setScreenStream(null);
      setHasScreen(false);
    });
  }, []);

  const createSessionProject = useCallback(
    async (input: {
      language: LanguageCode;
      focus: FocusId;
      focusLabel: string;
      cocreator: CoCreatorProjectState;
    }): Promise<ProjectRecord | null> => {
      const base = buildProject({
        ownerId: projectsOwnerId ?? 'local',
        kind: 'session',
        name: input.cocreator.prompt.trim()
          ? deriveProjectName(input.cocreator.prompt, input.focusLabel)
          : input.focusLabel,
        language: input.language,
        session: { focus: input.focus, focusLabel: input.focusLabel },
        cocreator: input.cocreator,
      });
      // A Co-Creator draft already open on this device becomes the session's
      // project instead of leaving an orphan behind.
      const draft = activeProjectRef.current;
      if (draft && draft.kind === 'cocreator') {
        try {
          const promoted = await patchProject(draft.id, {
            kind: 'session',
            name: hasGeneratedName(draft) ? base.name : draft.name,
            endedAt: null,
            status: 'active',
            language: input.language,
            session: { ...base.session, focus: input.focus, focusLabel: input.focusLabel },
            cocreator: {
              ...input.cocreator,
              history:
                input.cocreator.history.length > 0
                  ? input.cocreator.history
                  : draft.cocreator.history,
            },
          });
          if (promoted) {
            projectIdRef.current = promoted.id;
            liveProjectIdRef.current = promoted.id;
            setActiveProject(promoted);
            activeProjectRef.current = promoted;
            void projects.refresh();
            return promoted;
          }
        } catch {
          // Fall through to a fresh project row.
        }
      }
      const created = await createProjectRow({
        ownerId: projectsOwnerId ?? 'local',
        kind: 'session',
        name: base.name,
        id: base.id,
        language: input.language,
        session: base.session,
        cocreator: base.cocreator,
      });
      projectIdRef.current = created?.id ?? base.id;
      liveProjectIdRef.current = projectIdRef.current;
      const next = created ?? base;
      setActiveProject(next);
      activeProjectRef.current = next;
      return next;
    },
    [createProjectRow, projects, projectsOwnerId],
  );

  const beginLiveSession = useCallback(
    async (withScreen: boolean) => {
      if (starting) return;
      setStarting(true);
      setStartingMode(withScreen ? 'screen' : 'mic');
      setMicBlocked(false);
      setPickerCancelled(false);
      setStatusMessage(null);
      teardownLiveMedia();

      try {
        let acquiredScreen: MediaStream | null = null;
        if (withScreen) {
          try {
            acquiredScreen = await requestScreenStream();
          } catch {
            acquiredScreen = null;
          }
          if (!acquiredScreen) {
            setPickerCancelled(true);
            return;
          }
          screenStreamRef.current = acquiredScreen;
          setScreenStream(acquiredScreen);
          setHasScreen(true);
          bindScreenTrackEnd(acquiredScreen);
        } else {
          setHasScreen(false);
        }

        // Settle a draft that is still being saved, so it becomes this session's
        // project instead of a duplicate.
        await saveQueue.flush();

        sessionStartMsRef.current = Date.now();
        chatHistoryRef.current = [];
        turnsSinceCheckRef.current = Infinity;
        setCoCreatorChat([]);
        setElapsedSec(0);
        setMuted(false);
        mutedRef.current = false;
        setActiveSpeaker('quiet');
        setCaptionState(createCaptionState());
        setPins([]);
        setMarkers([]);
        setTakeaways([]);
        setSessionTranscript([]);
        setSpeakerNames({});
        setRecapLoading(false);
        setRecapError(null);
        setPartnerCaption('');

        // Every work session creates one project (projectId = UUID).
        const sessionCocreator: CoCreatorProjectState = {
          ...(cocreatorStateRef.current ?? {
            mode: 'image' as const,
            proactiveness: 'medium' as const,
            prompt: '',
            promptTouched: false,
            refinedPrompt: null,
            belief: null,
            clarifications: [],
            activeQuestionIndex: 0,
            advice: null,
            history: [],
            chat: [],
          }),
          chat: [],
        };
        await saveQueue.run(() =>
          createSessionProject({
            language: languageRef.current,
            focus: focusRef.current,
            focusLabel: focusLabelRef.current,
            cocreator: sessionCocreator,
          }),
        );

        if (isSpeechRecognitionSupported()) {
          recognizerRef.current?.start(languageRef.current);
        } else {
          setMuted(true);
          mutedRef.current = true;
        }

        // Continuous real-mic level for the user's own avatar lip-sync.
        // Never uses partner TTS audio: only the user's voice moves this avatar's mouth.
        if (!qaMode) void userVoiceRef.current?.start();

        transitionToStage('live');

        // Greet immediately — no API key / no setup wait
        const greeting = buildGreetingLine(languageRef.current, focusRef.current);
        window.clearTimeout(greetingTimerRef.current);
        greetingTimerRef.current = window.setTimeout(() => {
          if (!mountedRef.current) return;
          appendPartnerMessage(greeting.text, greeting.expression);
        }, 260);
      } finally {
        if (mountedRef.current) {
          setStarting(false);
          setStartingMode(null);
        }
      }
    },
    [
      appendPartnerMessage,
      bindScreenTrackEnd,
      createSessionProject,
      qaMode,
      saveQueue,
      starting,
      teardownLiveMedia,
      transitionToStage,
    ],
  );

  // Same clock as the transcript timestamps, right even when a background tab
  // throttles timers (usual while another window is being shared).
  const readSessionSec = useCallback(
    () =>
      qaMode
        ? elapsedSecRef.current
        : Math.max(0, Math.floor((Date.now() - sessionStartMsRef.current) / 1000)),
    [qaMode],
  );

  // Elapsed session clock on Live stage
  useEffect(() => {
    if (stage !== 'live' || qaMode) return;
    const id = window.setInterval(() => setElapsedSec(readSessionSec()), 1000);
    return () => window.clearInterval(id);
  }, [stage, qaMode, readSessionSec]);

  // Subtle crop-mark heartbeat while sharing screen
  useEffect(() => {
    if (stage !== 'live' || qaMode || !hasScreen) return;
    const id = window.setInterval(() => {
      if (hasScreenRef.current) triggerCropFlash();
    }, 1500);
    return () => window.clearInterval(id);
  }, [stage, qaMode, hasScreen, triggerCropFlash]);

  const handleToggleMute = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setStatusMessage(getTranslationCatalog(languageRef.current).speechUnsupported);
      return;
    }
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    if (nextMuted) {
      const waiting = utteranceRef.current?.take();
      if (waiting) void sendUserMessageRef.current(waiting.text, waiting);
      recognizerRef.current?.stop();
      userVoiceRef.current?.stop();
    } else {
      recognizerRef.current?.start(languageRef.current);
      if (!qaMode) void userVoiceRef.current?.start();
    }
  }, [qaMode]);

  const handleToggleVoiceReply = useCallback(() => {
    setVoiceReplyEnabled((prev) => {
      const next = !prev;
      if (!next) speakerRef.current?.stop();
      return next;
    });
  }, []);

  const handleSwitchWindow = useCallback(async () => {
    if (qaMode) return;
    let nextStream: MediaStream | null = null;
    try {
      nextStream = await requestScreenStream();
    } catch {
      return;
    }
    if (!nextStream) return;
    setVideoFading(true);
    window.clearTimeout(switchTimerRef.current);
    switchTimerRef.current = window.setTimeout(() => {
      const oldStream = screenStreamRef.current;
      screenStreamRef.current = nextStream;
      setScreenStream(nextStream);
      setHasScreen(true);
      bindScreenTrackEnd(nextStream);
      stopMediaStream(oldStream);
      setVideoFading(false);
    }, 180);
  }, [bindScreenTrackEnd, qaMode]);

  const handlePinFrame = useCallback((): string | null => {
    const captured = qaMode
      ? captureJpegFrame(document.querySelector<HTMLCanvasElement>('.artboard-video'), 1280, 0.85)
      : captureJpegFrame(videoRef.current, 1280, 0.85);
    const dataUrl = captured?.dataUrl || '';
    if (!dataUrl) return null;
    const nextPin: PinnedFrame = {
      id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      imageUrl: dataUrl,
      timestampSec: readSessionSec(),
      captions: getRecentCaptionPair(captionStateRef.current),
    };
    setPins((prev) => [...prev, nextPin]);
    return dataUrl;
  }, [qaMode, readSessionSec]);

  const handleMarkMoment = useCallback((): number => {
    const marker = createMarker(readSessionSec());
    setMarkers((prev) => [...prev, marker]);
    return marker.timestampSec;
  }, [readSessionSec]);

  const handleSendScreenChange = useCallback((enabled: boolean) => {
    setSendScreenEnabled(enabled);
    saveSendScreen(enabled);
  }, []);

  // Write the end of a session (or its recap) into that session's own project,
  // which may no longer be the one on screen. Runs inside the save queue.
  const persistProjectSession = useCallback(
    async (
      id: string,
      patch: {
        ended?: boolean;
        takeaways?: string[];
        pins?: PinnedFrame[];
        transcript?: TranscriptEntry[];
        speakerNames?: SpeakerNames;
        markers?: SessionMarker[];
        durationSec?: number;
      },
    ) => {
      try {
        const next = await patchProject(id, {
          ...(patch.ended ? { endedAt: new Date().toISOString(), status: 'ended' as const } : null),
          session: {
            ...(patch.durationSec !== undefined ? { durationSec: patch.durationSec } : null),
            ...(patch.takeaways ? { takeaways: patch.takeaways } : null),
            ...(patch.pins ? { pins: toProjectPins(patch.pins) } : null),
            ...(patch.transcript ? { transcript: patch.transcript } : null),
            ...(patch.speakerNames ? { speakerNames: patch.speakerNames } : null),
            ...(patch.markers ? { markers: patch.markers } : null),
          },
        });
        if (next && activeProjectRef.current?.id === id) {
          setActiveProject(next);
          activeProjectRef.current = next;
        }
      } catch {
        // Storage blocked: the session still ends normally.
      }
    },
    [],
  );

  const runRecapGeneration = useCallback(
    async (input: RecapInput) => {
      const onScreen = () => mountedRef.current && projectIdRef.current === input.projectId;
      const runs = recapRunsRef.current;
      // Only an older recap of the same project is replaced.
      runs.get(input.projectId)?.abort();
      runs.delete(input.projectId);
      const hasLines = input.transcript.length > 0;
      const controller = new AbortController();
      if (hasLines) runs.set(input.projectId, controller);
      if (onScreen()) {
        recapAbortRef.current = hasLines ? controller : null;
        setTakeaways([]);
        setRecapError(null);
        setRecapLoading(hasLines);
      }
      if (!hasLines) return;
      try {
        const items = await generateFreeRecap({
          focus: input.focus,
          language: languageRef.current,
          transcript: input.transcript,
          speakerNames: input.speakerNames,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (onScreen()) setTakeaways(items);
        void saveQueue.run(() => persistProjectSession(input.projectId, { takeaways: items }));
      } catch {
        if (controller.signal.aborted || !onScreen()) return;
        setRecapError(getTranslationCatalog(languageRef.current).freeAiErrorHint);
      } finally {
        if (runs.get(input.projectId) === controller) runs.delete(input.projectId);
        if (mountedRef.current && recapAbortRef.current === controller) {
          recapAbortRef.current = null;
          setRecapLoading(false);
        }
      }
    },
    [persistProjectSession, saveQueue],
  );

  const handleEndSession = useCallback(async () => {
    if (qaMode) {
      setTakeaways(QA_TAKEAWAYS);
      setRecapLoading(false);
      setRecapError(null);
      transitionToStage('post');
      return;
    }
    // Words still on screen as "being heard" are part of the session too.
    const unsent = speechInterimRef.current.trim();
    if (unsent) recordUserTurn(unsent);
    const transcript = getFullTranscript(
      unsent
        ? appendCaption(captionStateRef.current, {
            speaker: 'you',
            text: unsent,
            sessionStartMs: sessionStartMsRef.current,
          })
        : captionStateRef.current,
    );
    const endedPins = pinsRef.current;
    const endedMarkers = markersRef.current;
    const durationSec = readSessionSec();
    setElapsedSec(durationSec);
    teardownLiveMedia();
    setTakeaways([]);
    setSessionTranscript(transcript);
    setSpeakerNames({});
    setRecapError(null);
    setRecapLoading(transcript.length > 0);
    transitionToStage('post');
    // The project row records the ended session right away; the Co-Creator
    // panel stays mounted below the recap so work can continue on the project.
    void saveQueue.flush();
    const projectId = await saveQueue.run(async () => {
      // Its project may have been deleted mid-session: the ending needs a row to go to.
      if (!activeProjectRef.current) await saveProjectRef.current();
      const id = projectIdRef.current;
      liveProjectIdRef.current = null;
      await persistProjectSession(id, {
        ended: true,
        durationSec,
        pins: endedPins,
        transcript,
        markers: endedMarkers,
      });
      return id;
    });
    await runRecapGeneration({ projectId, focus: focusRef.current, transcript });
  }, [
    persistProjectSession,
    qaMode,
    readSessionSec,
    recordUserTurn,
    runRecapGeneration,
    saveQueue,
    teardownLiveMedia,
    transitionToStage,
  ]);

  // Save the shared state (Co-Creator workspace plus, during a session, its
  // transcript and snapshots) into the bound project, creating it when needed.
  // Only ever called through the save queue.
  saveProjectRef.current = async () => {
    const state = cocreatorStateRef.current;
    if (!state) return;
    const current = activeProjectRef.current;
    const isLive =
      liveProjectIdRef.current !== null && (!current || current.id === liveProjectIdRef.current);
    const session = isLive
      ? {
          durationSec: elapsedSecRef.current,
          pins: toProjectPins(pinsRef.current),
          transcript: getFullTranscript(captionStateRef.current),
          markers: markersRef.current,
        }
      : null;
    try {
      if (current) {
        if (!hasProjectChanges(current, state, session)) return;
        const next = await patchProject(current.id, {
          cocreator: state,
          ...(session ? { session } : null),
          ...(current.kind === 'cocreator' && hasGeneratedName(current)
            ? { name: deriveProjectName(state.prompt, current.name) }
            : null),
        });
        if (next) {
          setActiveProject(next);
          activeProjectRef.current = next;
          void projects.refresh();
          return;
        }
        // The row was deleted (possibly in another tab): keep the work in a new one.
      }
      const hasContent = state.promptTouched || state.history.length > 0 || state.chat.length > 0;
      if (!isLive && !hasContent) return;
      const created = await createProjectRow({
        ownerId: projectsOwnerId ?? 'local',
        kind: isLive ? 'session' : 'cocreator',
        name: deriveProjectName(state.prompt, isLive ? focusLabelRef.current : 'Co-Creator'),
        language: languageRef.current,
        cocreator: state,
        ...(session
          ? { session: { focus: focusRef.current, focusLabel: focusLabelRef.current, ...session } }
          : null),
      });
      if (created) {
        setActiveProject(created);
        activeProjectRef.current = created;
        projectIdRef.current = created.id;
        if (isLive) liveProjectIdRef.current = created.id;
      }
    } catch {
      // Storage blocked: the work stays in memory for this visit.
    }
  };

  const handleProjectState = useCallback(
    (state: CoCreatorProjectState) => {
      cocreatorStateRef.current = state;
      saveQueue.schedule();
    },
    [saveQueue],
  );

  // The conversation above lands in the project while the session runs, not only at its end.
  useEffect(() => {
    if (stage !== 'live' || qaMode) return;
    saveQueue.schedule();
  }, [captionState, markers, pins, qaMode, saveQueue, stage]);

  // Closing or hiding the tab must not drop the last edits.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void saveQueue.flush();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      void saveQueue.flush();
    };
  }, [saveQueue]);

  // Open a stored project: restore its recap into the post stage and load its
  // working state into the Co-Creator panel.
  const handleOpenProject = useCallback(
    async (id: string) => {
      try {
        await saveQueue.flush();
        const row = await saveQueue.run(async () => {
          const found = await getProject(id);
          if (!found) return null;
          // Switch what gets saved in the same step, so nothing from the
          // previous project can be written into this one.
          projectIdRef.current = found.id;
          activeProjectRef.current = found;
          cocreatorStateRef.current = found.cocreator;
          liveProjectIdRef.current = null;
          return found;
        });
        if (!row) return;
        saveQueue.cancel();
        if (stage === 'live') teardownLiveMedia();
        // A recap still being written keeps going and lands in its own project.
        recapAbortRef.current = recapRunsRef.current.get(row.id) ?? null;
        setActiveProject(row);
        const restoredChat = Array.isArray(row.cocreator.chat) ? row.cocreator.chat : [];
        setCoCreatorChat(restoredChat);
        chatHistoryRef.current = restoredChat.slice(-12).map((turn) => ({
          role: turn.role,
          text: turn.text,
        }));
        setPins(row.session.pins as PinnedFrame[]);
        setMarkers(readMarkers(row.session.markers));
        setTakeaways(row.session.takeaways);
        setSessionTranscript(row.session.transcript ?? []);
        setSpeakerNames(row.session.speakerNames ?? {});
        setRecapLoading(recapAbortRef.current !== null);
        setRecapError(null);
        setElapsedSec(row.session.durationSec);
        elapsedSecRef.current = row.session.durationSec;
        setPanelSeed((prev) => ({ key: prev.key + 1, state: row.cocreator }));
        if (stage !== 'post') transitionToStage('post');
      } catch {
        // Ignore storage errors.
      }
    },
    [saveQueue, stage, teardownLiveMedia, transitionToStage],
  );

  // Rebuild the recap of the project on screen from its transcript as edited.
  const handleRetryRecap = useCallback(() => {
    void runRecapGeneration({
      projectId: projectIdRef.current,
      focus: getFocusMode(activeProjectRef.current?.session.focus ?? focusRef.current).id,
      transcript: sessionTranscriptRef.current,
      speakerNames: speakerNamesRef.current,
    });
  }, [runRecapGeneration]);

  const handleTranscriptChange = useCallback(
    (transcript: TranscriptEntry[]) => {
      const projectId = projectIdRef.current;
      sessionTranscriptRef.current = transcript;
      setSessionTranscript(transcript);
      void saveQueue.run(() => persistProjectSession(projectId, { transcript }));
    },
    [persistProjectSession, saveQueue],
  );

  const handleSpeakerNamesChange = useCallback(
    (names: SpeakerNames) => {
      const projectId = projectIdRef.current;
      speakerNamesRef.current = names;
      setSpeakerNames(names);
      void saveQueue.run(() => persistProjectSession(projectId, { speakerNames: names }));
    },
    [persistProjectSession, saveQueue],
  );

  const handleSaveApiKey = useCallback(
    (key: string) => {
      const saved = saveApiKey(key);
      if (saved) {
        setStatusMessage(null);
        setRecapError(null);
      }
      return saved;
    },
    [saveApiKey],
  );

  const handleRemoveApiKey = useCallback(() => {
    removeApiKey();
  }, [removeApiKey]);

  // A brand-new session starts clean; the previous project stays listed.
  const handleNewSession = useCallback(async () => {
    await saveQueue.flush();
    saveQueue.cancel();
    recapAbortRef.current = null;
    projectIdRef.current = createEphemeralProjectId();
    activeProjectRef.current = null;
    cocreatorStateRef.current = null;
    chatHistoryRef.current = [];
    setActiveProject(null);
    setCoCreatorChat([]);
    setPanelSeed((prev) => ({ key: prev.key + 1, state: null }));
    setPickerCancelled(false);
    setMicBlocked(false);
    setStatusMessage(null);
    setRecapLoading(false);
    setRecapError(null);
    transitionToStage('setup');
  }, [saveQueue, transitionToStage]);

  const getUserVoiceLevel = useCallback(() => {
    // While the AI partner is speaking (TTS), never let its audio bleed into the
    // user's own avatar mouth — the camera avatar only lip-syncs to the user.
    if (speakerRef.current?.isSpeaking()) return { level: 0, speaking: false };
    return userVoiceRef.current?.sample(performance.now()) ?? { level: 0, speaking: false };
  }, []);
  const getPartnerVoiceLevel = useCallback(() => speakerRef.current?.getLevel() ?? 0, []);
  const getGeminiSpectrum = useCallback(() => speakerRef.current?.getSpectrum() ?? null, []);
  const getUserSpectrum = useCallback(() => {
    const arr = userSpectrumRef.current;
    if (speechInterim && speechListening) {
      const tNow = performance.now() * 0.01;
      for (let i = 0; i < arr.length; i++) {
        arr[i] = Math.round((0.4 + 0.6 * Math.abs(Math.sin(tNow + i * 0.4))) * 180);
      }
    } else {
      arr.fill(0);
    }
    return arr;
  }, [speechInterim, speechListening]);

  const focusLabel = t.focusLabels[getFocusMode(focus).id] ?? getFocusMode(focus).label;
  focusLabelRef.current = focusLabel;

  const openProjectRef = useRef(handleOpenProject);
  openProjectRef.current = handleOpenProject;

  // Renaming or deleting the bound project also updates what is being saved.
  const managedProjects: ProjectsController = useMemo(
    () => ({
      ...projects,
      renameProject: (id, name) =>
        saveQueue.run(async () => {
          await projects.renameProject(id, name);
          const trimmed = name.trim().slice(0, 80);
          const current = activeProjectRef.current;
          if (!trimmed || current?.id !== id) return;
          activeProjectRef.current = { ...current, name: trimmed };
          setActiveProject(activeProjectRef.current);
        }),
      removeProject: (id) => {
        if (activeProjectRef.current?.id === id) saveQueue.cancel();
        return saveQueue.run(async () => {
          await projects.removeProject(id);
          if (activeProjectRef.current?.id !== id) return;
          activeProjectRef.current = null;
          projectIdRef.current = createEphemeralProjectId();
          setActiveProject(null);
        });
      },
    }),
    [projects, saveQueue],
  );

  const panelProjects: ProjectsController = useMemo(() => {
    if (!qaMode) return managedProjects;
    return {
      ...managedProjects,
      projects: [
        ...qaProjects.map((item) => ({
          id: item.id,
          ownerId: 'qa-owner',
          kind: 'session' as const,
          name: item.name,
          createdAt: item.updatedAt,
          updatedAt: item.updatedAt,
          endedAt: item.endedAt,
          status: item.endedAt ? ('ended' as const) : ('active' as const),
          language,
          mode: 'image' as const,
          prompt: item.prompt,
          pinCount: pins.length,
          takeawayCount: takeaways.length,
          historyCount: 0,
        })),
        ...projects.projects,
      ],
      openProject: async (id: string) => {
        if (id.startsWith('qa-')) return null;
        const row = await projects.openProject(id);
        if (row) void openProjectRef.current(id);
        return row;
      },
    } as ProjectsController;
  }, [language, managedProjects, pins.length, projects, qaMode, qaProjects, takeaways.length]);

  const handlePanelOpenProject = useCallback((id: string) => {
    void openProjectRef.current(id);
  }, []);
  const handleSendToPartner = useCallback((message: string) => {
    void sendUserMessageRef.current(message);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  const liveStatus = useMemo<LiveSyncStatus | null>(() => {
    if (stage !== 'live') return null;
    return {
      interim: muted ? '' : speechInterim,
      thinking: partnerThinking,
      label: partnerThinking
        ? t.thinking
        : partnerSpeaking
          ? t.speaking
          : speechListening
            ? t.listening
            : null,
    };
  }, [muted, partnerSpeaking, partnerThinking, speechInterim, speechListening, stage, t]);

  return (
    <div className={`app-shell ${stage === 'live' ? 'app-shell--live' : 'app-shell--studio'}`}>
      {stage === 'live' && (
        <header className={`app-header ${headerScrolled ? 'app-header--scrolled' : ''}`}>
          <div className="header-inner">
            <span className="wordmark">
              <CoWorkingIcon size={26} className="wordmark-icon" />
              <span>{t.appName}</span>
            </span>
            <div className="header-status">
              <LanguageToggle language={language} onChange={setLanguage} compact />
              <span className="live-meta">
                <span className="live-meta-dot" aria-hidden="true" />
                <span className="live-meta-text">{focusLabel}</span>
                <span className="live-meta-clock">{formatClock(elapsedSec)}</span>
              </span>
            </div>
          </div>
        </header>
      )}

      {stage === 'setup' && (
        <main className={`app-stage ${stageExiting ? 'app-stage--exiting' : 'app-stage--entering'}`}>
          <SetupStage
            language={language}
            onLanguageChange={setLanguage}
            t={t}
            avatarConfig={avatarConfig}
            onAvatarConfigChange={handleAvatarConfigChange}
            partnerSource={partnerSource}
            onPartnerSourceChange={setPartnerSource}
            partnerExpression={partnerExpression}
            onPartnerExpressionChange={setPartnerExpression}
            userAvatarEnabled={userAvatarEnabled}
            onToggleUserAvatar={() => setUserAvatarEnabled((v) => !v)}
            partnerAvatarEnabled={partnerAvatarEnabled}
            onTogglePartnerAvatar={() => setPartnerAvatarEnabled((v) => !v)}
            focus={focus}
            onFocusChange={setFocus}
            voiceReplyEnabled={voiceReplyEnabled}
            onVoiceReplyEnabledChange={setVoiceReplyEnabled}
            micBlocked={micBlocked}
            screenShareSupported={screenShareSupported}
            pickerCancelled={pickerCancelled}
            starting={starting}
            startingMode={startingMode}
            onStartConversation={() => void beginLiveSession(false)}
            onShareScreenAndStart={() => void beginLiveSession(true)}
            hasApiKey={hasApiKey}
            onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
            screenVision={
              <ScreenVisionStatus
                language={language}
                variant="setup"
                hasApiKey={hasApiKey}
                enabled={sendScreenEnabled}
                canShare={screenShareSupported}
                onEnabledChange={handleSendScreenChange}
                onAddKey={() => setApiKeyModalOpen(true)}
              />
            }
          />
        </main>
      )}

      {stage === 'live' && (
        <LiveStage
          language={language}
          t={t}
          avatarConfig={avatarConfig}
          onAvatarConfigChange={handleAvatarConfigChange}
          partnerSource={partnerSource}
          onPartnerSourceChange={setPartnerSource}
          partnerExpression={partnerExpression}
          onPartnerExpressionChange={setPartnerExpression}
          userAvatarEnabled={userAvatarEnabled}
          onToggleUserAvatar={() => setUserAvatarEnabled((v) => !v)}
          partnerAvatarEnabled={partnerAvatarEnabled}
          onTogglePartnerAvatar={() => setPartnerAvatarEnabled((v) => !v)}
          partnerSpeaking={partnerSpeaking}
          partnerThinking={partnerThinking}
          partnerCaption={partnerCaption}
          hasPartnerReplay={hasPartnerReplay}
          voiceReplyEnabled={voiceReplyEnabled}
          onToggleVoiceReply={handleToggleVoiceReply}
          onReplayPartner={() => void speakerRef.current?.replay()}
          onStopPartnerSpeech={() => speakerRef.current?.stop()}
          getPartnerVoiceLevel={getPartnerVoiceLevel}
          getUserVoiceLevel={qaMode ? undefined : getUserVoiceLevel}
          speechListening={speechListening}
          speechInterim={speechInterim}
          speechSupported={speechSupported}
          onSendText={(text) => void sendUserMessage(text)}
          onFixHeard={qaMode ? undefined : handleFixHeard}
          stageClassName={`app-stage ${stageExiting ? 'app-stage--exiting' : 'app-stage--entering'}`}
          screenStream={screenStream}
          hasScreen={hasScreen}
          muted={muted}
          elapsedSec={elapsedSec}
          pinCount={pins.length}
          cropFlash={cropFlash}
          videoFading={videoFading}
          statusMessage={statusMessage}
          captionRows={getVisibleRows(captionState)}
          captionAnnouncements={captionState.completedAnnouncements}
          activeSpeaker={activeSpeaker}
          videoRef={videoRef}
          getUserSpectrum={qaMode ? undefined : getUserSpectrum}
          getGeminiSpectrum={qaMode ? undefined : getGeminiSpectrum}
          qaMockCanvas={qaMode === 'live' || qaMode === 'live-pip' ? 'pricing-card' : null}
          qaGeminiLevels={qaMode === 'live' || qaMode === 'mobile-live' ? QA_GEMINI_RULER_LEVELS : null}
          qaUserLevels={qaMode === 'live' || qaMode === 'mobile-live' ? QA_USER_RULER_LEVELS : null}
          qaForceInPip={qaMode === 'live-pip'}
          onToggleMute={handleToggleMute}
          onSwitchWindow={() => void handleSwitchWindow()}
          onPinFrame={handlePinFrame}
          onEnd={() => void handleEndSession()}
          markButton={
            <MarkMomentButton language={language} count={markers.length} onMark={handleMarkMoment} />
          }
          screenVision={
            <ScreenVisionStatus
              language={language}
              variant="live"
              hasApiKey={hasApiKey}
              enabled={sendScreenEnabled}
              sending={partnerThinking && screenAttached}
              onEnabledChange={handleSendScreenChange}
              onAddKey={() => setApiKeyModalOpen(true)}
            />
          }
        />
      )}

      {stage === 'post' && (
        <main className={`app-stage ${stageExiting ? 'app-stage--exiting' : 'app-stage--entering'}`}>
          <PostStage
            t={t}
            language={language}
            onLanguageChange={setLanguage}
            focusLabel={focusLabel}
            durationSec={elapsedSec}
            pins={pins}
            sources={qaMode === 'post' ? QA_SOURCES : []}
            takeaways={takeaways}
            recapLoading={recapLoading}
            recapError={recapError}
            onRetryRecap={handleRetryRecap}
            onNewSession={() => void handleNewSession()}
            projectId={activeProject?.id ?? null}
            spokenLanguage={activeProject?.language}
            transcript={sessionTranscript}
            speakerNames={speakerNames}
            onTranscriptChange={handleTranscriptChange}
            onSpeakerNamesChange={handleSpeakerNamesChange}
            hasApiKey={hasApiKey}
            onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
            markers={markers}
          />
        </main>
      )}

      <div className={`cocreator-host cocreator-host--${stage}`}>
        <CoCreatorPanel
          key={panelSeed.key}
          language={language}
          onSendToPartner={stage === 'live' ? handleSendToPartner : undefined}
          projects={panelProjects}
          projectId={activeProject?.id ?? null}
          projectName={activeProject?.name ?? null}
          chatTurns={coCreatorChat}
          liveStatus={liveStatus}
          initialState={panelSeed.state}
          onProjectState={handleProjectState}
          onOpenProject={handlePanelOpenProject}
          briefProposal={briefProposal?.scope === panelSeed.key ? briefProposal : null}
          onBriefProposalDone={clearBriefProposal}
        />
      </div>

      <ApiKeyModal
        open={apiKeyModalOpen}
        hasKey={hasApiKey}
        language={language}
        onClose={() => setApiKeyModalOpen(false)}
        onSaveKey={handleSaveApiKey}
        onRemoveKey={handleRemoveApiKey}
      />
    </div>
  );
}

export default App;
