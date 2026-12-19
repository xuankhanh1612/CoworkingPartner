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
  requestScreenStream,
  stopMediaStream,
} from './audio/screenCapture.ts';
import {
  loadAvatarBg,
  loadAvatarLighting,
  saveAvatarBg,
  saveAvatarLighting,
} from './avatar/settings.ts';
import type { AvatarStudioConfig } from './components/AvatarStudio.tsx';
import { CoCreatorPanel } from './components/CoCreatorPanel.tsx';
import { CoWorkingIcon } from './components/Icons.tsx';
import { LanguageToggle } from './components/LanguageToggle.tsx';
import { LiveStage } from './components/LiveStage.tsx';
import type { PartnerAvatarSource } from './components/PartnerAvatar.tsx';
import { PipHud } from './components/PipHud.tsx';
import { PostStage } from './components/PostStage.tsx';
import { SetupStage } from './components/SetupStage.tsx';
import { getTranslationCatalog } from './lib/avatarI18n.ts';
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
  FreeSpeechRecognizer,
  FreeVoiceSpeaker,
  isSpeechRecognitionSupported,
} from './lib/freeSpeech.ts';
import { getLanguageInfo, normalizeLanguage, type LanguageCode } from './lib/languages.js';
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
  focus: FocusId;
  transcript: TranscriptEntry[];
}

const LANGUAGE_STORAGE_KEY = 'coworking-partner-lang';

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
  return 'en';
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
    source: { kind: 'sample' },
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

  // Avatar 2 (Partner — Aka Inochi2D default, switchable to Midori / VRM / Miko / custom file)
  const [partnerSource, setPartnerSource] = useState<PartnerAvatarSource>({ kind: 'aka' });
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
  const [takeaways, setTakeaways] = useState<string[]>(() =>
    qaMode === 'post' ? QA_TAKEAWAYS : [],
  );
  const [recapLoading, setRecapLoading] = useState(qaMode === 'post-loading');
  const [recapError, setRecapError] = useState<string | null>(null);

  // Mutable refs for speech, history, media
  const speakerRef = useRef<FreeVoiceSpeaker | null>(null);
  const recognizerRef = useRef<FreeSpeechRecognizer | null>(null);
  const chatHistoryRef = useRef<FreeAiTurn[]>([]);
  const chatAbortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const sessionStartMsRef = useRef<number>(Date.now());
  const mountedRef = useRef(true);
  const stageTimerRef = useRef(0);
  const switchTimerRef = useRef(0);
  const cropFlashTimerRef = useRef(0);
  const recapAbortRef = useRef<AbortController | null>(null);
  const lastRecapInputRef = useRef<RecapInput | null>(null);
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

  const appendPartnerMessage = useCallback(
    (text: string, expression: LiveExpression) => {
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
      if (voiceReplyRef.current && speakerRef.current) {
        setHasPartnerReplay(true);
        void speakerRef.current.speak(text, languageRef.current);
      }
    },
    [],
  );

  const sendUserMessage = useCallback(
    async (rawInput: string) => {
      const text = rawInput.trim();
      if (!text) return;
      speakerRef.current?.stop();
      chatAbortRef.current?.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      setStatusMessage(null);
      setActiveSpeaker('you');
      setCaptionState((prev) => {
        const next = appendCaption(prev, {
          speaker: 'you',
          text,
          nowMs: Date.now(),
          sessionStartMs: sessionStartMsRef.current,
        });
        return announceCompletedSpeakerRow(next, 'you');
      });

      const historySnapshot = chatHistoryRef.current.slice(-6);
      chatHistoryRef.current = [
        ...chatHistoryRef.current.slice(-12),
        { role: 'user', text },
      ];

      setPartnerThinking(true);
      try {
        const system = buildPartnerSystemPrompt(
          focusRef.current,
          languageRef.current,
          hasScreenRef.current,
        );
        const reply = await freeAiChatReply({
          system,
          history: historySnapshot,
          input: text,
          language: languageRef.current,
          signal: controller.signal,
        });
        if (!mountedRef.current || chatAbortRef.current !== controller) return;
        appendPartnerMessage(reply.text, reply.expression);
      } catch (err) {
        if (!mountedRef.current || controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : '';
        const cat = getTranslationCatalog(languageRef.current);
        if (msg.startsWith('RATE_LIMIT:')) {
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
    [appendPartnerMessage],
  );

  const sendUserMessageRef = useRef(sendUserMessage);
  sendUserMessageRef.current = sendUserMessage;

  // Initialize free Web Speech STT recognizer once
  useEffect(() => {
    const recognizer = new FreeSpeechRecognizer({
      onInterim: (text) => {
        if (!mountedRef.current) return;
        setSpeechInterim(text);
        if (text) setActiveSpeaker('you');
      },
      onFinal: (text) => {
        if (!mountedRef.current) return;
        setSpeechInterim('');
        if (!mutedRef.current) {
          void sendUserMessageRef.current(text);
        }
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
    recognizerRef.current?.stop();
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
    setCropFlash(false);
    setVideoFading(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(stageTimerRef.current);
      recapAbortRef.current?.abort();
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

        sessionStartMsRef.current = Date.now();
        chatHistoryRef.current = [];
        setElapsedSec(0);
        setMuted(false);
        mutedRef.current = false;
        setActiveSpeaker('quiet');
        setCaptionState(createCaptionState());
        setPins([]);
        setTakeaways([]);
        setRecapLoading(false);
        setRecapError(null);
        setPartnerCaption('');

        if (isSpeechRecognitionSupported()) {
          recognizerRef.current?.start(languageRef.current);
        } else {
          setMuted(true);
          mutedRef.current = true;
        }

        transitionToStage('live');

        // Greet immediately — no API key / no setup wait
        const greeting = buildGreetingLine(languageRef.current, focusRef.current);
        window.setTimeout(() => {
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
    [appendPartnerMessage, bindScreenTrackEnd, starting, teardownLiveMedia, transitionToStage],
  );

  // Elapsed session clock on Live stage
  useEffect(() => {
    if (stage !== 'live' || qaMode) return;
    const id = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [stage, qaMode]);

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
      recognizerRef.current?.stop();
    } else {
      recognizerRef.current?.start(languageRef.current);
    }
  }, []);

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
      timestampSec: elapsedSecRef.current,
      captions: getRecentCaptionPair(captionStateRef.current),
    };
    setPins((prev) => [...prev, nextPin]);
    return dataUrl;
  }, [qaMode]);

  const runRecapGeneration = useCallback(async (input: RecapInput) => {
    recapAbortRef.current?.abort();
    if (input.transcript.length === 0) {
      setTakeaways([]);
      setRecapError(null);
      setRecapLoading(false);
      return;
    }
    const controller = new AbortController();
    recapAbortRef.current = controller;
    setTakeaways([]);
    setRecapError(null);
    setRecapLoading(true);
    try {
      const items = await generateFreeRecap({
        focus: input.focus,
        language: languageRef.current,
        transcript: input.transcript,
        signal: controller.signal,
      });
      if (!mountedRef.current || recapAbortRef.current !== controller) return;
      setTakeaways(items);
    } catch {
      if (!mountedRef.current || controller.signal.aborted) return;
      setRecapError(getTranslationCatalog(languageRef.current).freeAiErrorHint);
    } finally {
      if (mountedRef.current && recapAbortRef.current === controller) {
        recapAbortRef.current = null;
        setRecapLoading(false);
      }
    }
  }, []);

  const handleEndSession = useCallback(async () => {
    if (qaMode) {
      setTakeaways(QA_TAKEAWAYS);
      setRecapLoading(false);
      setRecapError(null);
      transitionToStage('post');
      return;
    }
    const recapInput: RecapInput = {
      focus,
      transcript: getFullTranscript(captionStateRef.current),
    };
    lastRecapInputRef.current = recapInput;
    teardownLiveMedia();
    transitionToStage('post');
    await runRecapGeneration(recapInput);
  }, [focus, qaMode, runRecapGeneration, teardownLiveMedia, transitionToStage]);

  const handleRetryRecap = useCallback(() => {
    if (lastRecapInputRef.current) void runRecapGeneration(lastRecapInputRef.current);
  }, [runRecapGeneration]);

  const handleNewSession = useCallback(() => {
    recapAbortRef.current?.abort();
    recapAbortRef.current = null;
    setPickerCancelled(false);
    setMicBlocked(false);
    setStatusMessage(null);
    setRecapLoading(false);
    setRecapError(null);
    transitionToStage('setup');
  }, [transitionToStage]);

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
                <span className="live-meta-clock">· {formatClock(elapsedSec)}</span>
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
          />
          <CoCreatorPanel language={language} />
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
          speechListening={speechListening}
          speechInterim={speechInterim}
          speechSupported={speechSupported}
          onSendText={(text) => void sendUserMessage(text)}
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
        />
      )}

      {stage === 'live' && (
        <div className="cocreator-live-host">
          <CoCreatorPanel
            language={language}
            onSendToPartner={(msg) => {
              void sendUserMessage(msg);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </div>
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
            onNewSession={handleNewSession}
          />
        </main>
      )}
    </div>
  );
}

export default App;
