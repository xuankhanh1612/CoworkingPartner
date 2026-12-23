/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Proactive Co-Creator panel mounted right beneath the Setup & Live workspace.
// Zero AI API key (free Gemini Nano / Pollinations / local structured fallback).
// Strictly NO cryptocurrency and NO Solana tab.

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  CO_CREATOR_MODES,
  analyzePromptWithFreeAi,
  buildLiveConversationContext,
  buildLocalBeliefState,
  buildLocalClarifications,
  carryClarificationAnswers,
  formatLiveConversationForBrief,
  generateFreeCoCreatorAdvice,
  getDefaultPrompt,
  hasUserTurn,
  loadCoCreatorHistory,
  refineBriefWithFreeAi,
  sanitizeNoCryptoText,
  saveCoCreatorHistory,
  type AdviceCard,
  type BeliefState,
  type ClarificationItem,
  type CoCreatorChatTurn,
  type CoCreatorHistoryEntry,
  type CoCreatorMode,
  type Proactiveness,
} from '../lib/coCreator.ts';
import { getCoCreatorStrings } from '../lib/coCreatorI18n.ts';
import type { LanguageCode } from '../lib/languages.js';
import type { CoCreatorProjectState } from '../lib/projectsDb.ts';
import type { ProjectsController } from '../hooks/useProjects.ts';
import type { BriefProposal, BriefSnapshot } from '../lib/briefProposal.ts';
import { BriefProposalReview } from './BriefProposalReview.tsx';
import { GamePortalPanel } from './GamePortalPanel.tsx';

/** What is happening in the conversation above right now. */
export interface LiveSyncStatus {
  /** Words being recognised, before they become a chat turn. */
  interim: string;
  thinking: boolean;
  /** Localized status (listening, thinking, speaking), or null when idle. */
  label: string | null;
}

export interface CoCreatorPanelProps {
  language: LanguageCode;
  onSendToPartner?: (message: string) => void;
  /** Live conversation with Miko (top of the page), kept in sync both ways. */
  chatTurns?: CoCreatorChatTurn[];
  /** Controller for the IndexedDB project library (list / open / rename / delete). */
  projects?: ProjectsController | null;
  /** Id of the project currently bound to this panel, if any. */
  projectId?: string | null;
  /** Human name of the bound project, shown as the saved-state tag. */
  projectName?: string | null;
  /** Live status of the conversation above; null outside a session. */
  liveStatus?: LiveSyncStatus | null;
  /**
   * Working state of the bound project, read ONCE when this panel mounts. App
   * keeps one panel mounted across setup, live and recap, and changes its
   * `key` to load another project or start clean.
   */
  initialState?: CoCreatorProjectState | null;
  /** Latest working state, emitted so the bound project row can persist it. */
  onProjectState?: (state: CoCreatorProjectState) => void;
  /** Open a stored project (App loads its recap and Co-Creator state). */
  onOpenProject?: (id: string) => void;
  /** Brief change Miko suggested for this workspace, waiting for the user. */
  briefProposal?: BriefProposal | null;
  onBriefProposalDone?: () => void;
}

type ToolTab = 'clarify' | 'graph' | 'attributes';

const EMPTY_CHAT: CoCreatorChatTurn[] = [];

const NODE_POSITIONS = [
  { x: 165, y: 62 },
  { x: 435, y: 62 },
  { x: 165, y: 186 },
  { x: 435, y: 186 },
  { x: 300, y: 124 },
  { x: 300, y: 238 },
];

export const CoCreatorPanel = memo(function CoCreatorPanel({
  language,
  onSendToPartner,
  chatTurns,
  projects = null,
  projectId = null,
  projectName = null,
  liveStatus = null,
  initialState = null,
  onProjectState,
  onOpenProject,
  briefProposal = null,
  onBriefProposalDone,
}: CoCreatorPanelProps) {
  const strings = useMemo(() => getCoCreatorStrings(language), [language]);
  const projectStrings = strings.projects;
  const durableStorage = Boolean(projects?.available);

  const bootRef = useRef<CoCreatorProjectState | null>(initialState);
  const boot = bootRef.current;

  const [mode, setMode] = useState<CoCreatorMode>(boot?.mode ?? 'image');
  const [proactiveness, setProactiveness] = useState<Proactiveness>(boot?.proactiveness ?? 'medium');
  const [prompt, setPrompt] = useState<string>(() => boot?.prompt ?? getDefaultPrompt(boot?.mode ?? 'image', language));
  const [promptTouched, setPromptTouched] = useState(boot?.promptTouched ?? false);

  const [toolTab, setToolTab] = useState<ToolTab>('clarify');
  const [belief, setBelief] = useState<BeliefState>(() =>
    boot?.belief ?? buildLocalBeliefState(boot?.prompt ?? getDefaultPrompt(boot?.mode ?? 'image', language), boot?.mode ?? 'image', language),
  );
  const [clarifications, setClarifications] = useState<ClarificationItem[]>(() =>
    boot?.clarifications?.length ? boot.clarifications : buildLocalClarifications(boot?.mode ?? 'image', boot?.proactiveness ?? 'medium', language),
  );
  const [activeQIndex, setActiveQIndex] = useState(boot?.activeQuestionIndex ?? 0);
  const [customAnswer, setCustomAnswer] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(() => belief.entities[0]?.id ?? '');
  const [newAttrName, setNewAttrName] = useState('');
  const [newAttrValue, setNewAttrValue] = useState('');

  const [advice, setAdvice] = useState<AdviceCard | null>(boot?.advice ?? null);
  const [copiedAdvice, setCopiedAdvice] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [refining, setRefining] = useState(false);
  const [advising, setAdvising] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [refinedDraft, setRefinedDraft] = useState<string | null>(boot?.refinedPrompt ?? null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<CoCreatorHistoryEntry[]>(() =>
    boot ? boot.history : durableStorage ? [] : loadCoCreatorHistory(),
  );
  const syncedChat = chatTurns ?? boot?.chat ?? EMPTY_CHAT;
  // Until the user writes a brief of their own, the brief follows the conversation.
  const canFollowChat = useMemo(() => hasUserTurn(syncedChat), [syncedChat]);
  const followingChat = canFollowChat && !promptTouched;
  const autoBrief = useMemo(
    () =>
      (canFollowChat ? formatLiveConversationForBrief(syncedChat, language) : '') ||
      getDefaultPrompt(mode, language),
    [canFollowChat, language, mode, syncedChat],
  );
  // A following brief already is the conversation, so it is not sent twice.
  const liveContext = useMemo(
    () => (followingChat ? '' : buildLiveConversationContext(syncedChat)),
    [followingChat, syncedChat],
  );
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const reviewDialogRef = useRef<HTMLDialogElement | null>(null);
  const historyDialogRef = useRef<HTMLDialogElement | null>(null);
  const projectsDialogRef = useRef<HTMLDialogElement | null>(null);
  const chatListRef = useRef<HTMLUListElement | null>(null);
  const chatPinnedRef = useRef(true);
  // Bumped when the workspace changes subject, so late AI results are dropped.
  const subjectRef = useRef(0);

  const persistHistory = (next: CoCreatorHistoryEntry[]) => {
    if (!durableStorage) saveCoCreatorHistory(next);
  };

  // Emit the working state so the bound project row keeps it. The callback is
  // read through a ref so a parent re-render never re-triggers a save.
  const onProjectStateRef = useRef(onProjectState);
  onProjectStateRef.current = onProjectState;
  useEffect(() => {
    onProjectStateRef.current?.({
      mode,
      proactiveness,
      prompt,
      promptTouched,
      refinedPrompt: refinedDraft,
      belief,
      clarifications,
      activeQuestionIndex: activeQIndex,
      advice,
      history,
      chat: syncedChat,
    });
  }, [
    mode,
    proactiveness,
    prompt,
    promptTouched,
    refinedDraft,
    belief,
    clarifications,
    activeQIndex,
    advice,
    history,
    syncedChat,
  ]);

  // While the brief is automatic, keep it on the conversation (or the localized
  // starter). Analysis, added attributes and answers are never thrown away here.
  const autoBasisRef = useRef({ language, mode, proactiveness });
  useEffect(() => {
    const basis = autoBasisRef.current;
    autoBasisRef.current = { language, mode, proactiveness };
    if (promptTouched) return;
    if (prompt !== autoBrief) {
      const starter = JSON.stringify(buildLocalBeliefState(prompt, basis.mode, basis.language));
      setPrompt(autoBrief);
      setBelief((prev) =>
        JSON.stringify(prev) === starter ? buildLocalBeliefState(autoBrief, mode, language) : prev,
      );
    }
    if (
      basis.language !== language ||
      basis.mode !== mode ||
      basis.proactiveness !== proactiveness
    ) {
      const next = buildLocalClarifications(mode, proactiveness, language);
      setClarifications((prev) => carryClarificationAnswers(prev, next));
      setActiveQIndex((i) => Math.min(i, next.length - 1));
    }
  }, [autoBrief, language, mode, proactiveness, prompt, promptTouched]);

  // Follow the newest turn inside the strip unless the user scrolled back.
  useEffect(() => {
    const list = chatListRef.current;
    if (list && chatPinnedRef.current) list.scrollTop = list.scrollHeight;
  }, [syncedChat, liveStatus]);

  useEffect(() => {
    const dialog = reviewDialogRef.current;
    if (!dialog) return;
    if (reviewOpen && !dialog.open) dialog.showModal();
    if (!reviewOpen && dialog.open) dialog.close();
  }, [reviewOpen]);

  useEffect(() => {
    const dialog = historyDialogRef.current;
    if (!dialog) return;
    if (historyOpen && !dialog.open) dialog.showModal();
    if (!historyOpen && dialog.open) dialog.close();
  }, [historyOpen]);

  useEffect(() => {
    const dialog = projectsDialogRef.current;
    if (!dialog) return;
    if (projectsOpen && !dialog.open) dialog.showModal();
    if (!projectsOpen && dialog.open) dialog.close();
  }, [projectsOpen]);

  const recordHistory = (entry: Omit<CoCreatorHistoryEntry, 'id' | 'createdAt'>) => {
    const full: CoCreatorHistoryEntry = {
      ...entry,
      id: `cc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setHistory((prev) => {
      const next = [full, ...prev].slice(0, 20);
      persistHistory(next);
      return next;
    });
  };

  /** A brief written by hand stops following the chat and outdates the refined draft. */
  const editBrief = (next: string) => {
    setPromptTouched(true);
    setPrompt(next);
    setRefinedDraft((prev) => (prev === next ? prev : null));
    // A graph nobody analysed or edited yet keeps describing the current brief.
    const starter = JSON.stringify(buildLocalBeliefState(prompt, mode, language));
    setBelief((prev) =>
      JSON.stringify(prev) === starter ? buildLocalBeliefState(next, mode, language) : prev,
    );
  };

  /** Take back an applied proposal; attributes and answers added since are kept. */
  const restoreBrief = (before: BriefSnapshot, applied: string) => {
    setPromptTouched(before.promptTouched);
    setPrompt(before.prompt);
    setRefinedDraft((prev) => prev ?? before.refinedPrompt);
    const starter = JSON.stringify(buildLocalBeliefState(applied, mode, language));
    setBelief((prev) =>
      JSON.stringify(prev) === starter ? buildLocalBeliefState(before.prompt, mode, language) : prev,
    );
  };

  const handleModeChange = (nextMode: CoCreatorMode) => {
    subjectRef.current += 1;
    setMode(nextMode);
    setPromptTouched(false);
    setRefinedDraft(null);
    const nextPrompt = canFollowChat ? autoBrief : getDefaultPrompt(nextMode, language);
    setPrompt(nextPrompt);
    const nextBelief = buildLocalBeliefState(nextPrompt, nextMode, language);
    setBelief(nextBelief);
    setSelectedNodeId(nextBelief.entities[0]?.id ?? '');
    setClarifications(buildLocalClarifications(nextMode, proactiveness, language));
    setActiveQIndex(0);
    setAdvice(null);
  };

  const handleAnalyze = async () => {
    const clean = sanitizeNoCryptoText(prompt);
    if (!clean || analyzing) return;
    setAnalyzing(true);
    const subject = subjectRef.current;
    try {
      const result = await analyzePromptWithFreeAi({
        prompt: clean,
        mode,
        proactiveness,
        language,
        liveContext,
      });
      if (subject !== subjectRef.current) return;
      setBelief(result.belief);
      setSelectedNodeId(result.belief.entities[0]?.id ?? '');
      setClarifications(result.clarifications);
      setActiveQIndex(0);
      setToolTab('clarify');
      recordHistory({
        mode,
        prompt: clean,
        refinedPrompt: refinedDraft,
        belief: result.belief,
        clarifications: result.clarifications,
        advice,
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRefine = async () => {
    const clean = sanitizeNoCryptoText(prompt);
    if (!clean || refining) return;
    setRefining(true);
    const subject = subjectRef.current;
    try {
      const result = await refineBriefWithFreeAi({
        prompt: clean,
        mode,
        belief,
        clarifications,
        language,
        liveContext,
      });
      if (subject !== subjectRef.current) return;
      setRefinedDraft(result.text);
      setReviewOpen(true);
      recordHistory({
        mode,
        prompt: clean,
        refinedPrompt: result.text,
        belief,
        clarifications,
        advice,
      });
    } finally {
      setRefining(false);
    }
  };

  const handleGetAdvice = async () => {
    const clean = sanitizeNoCryptoText(prompt);
    if (!clean || advising) return;
    setAdvising(true);
    const subject = subjectRef.current;
    try {
      const nextAdvice = await generateFreeCoCreatorAdvice({
        prompt: clean,
        mode,
        belief,
        clarifications,
        language,
        liveContext,
      });
      if (subject !== subjectRef.current) return;
      setAdvice(nextAdvice);
      recordHistory({
        mode,
        prompt: clean,
        refinedPrompt: refinedDraft,
        belief,
        clarifications,
        advice: nextAdvice,
      });
    } finally {
      setAdvising(false);
    }
  };

  const activeQuestion = clarifications[activeQIndex] ?? null;

  const setQuestionAnswer = (index: number, answer: string) => {
    setClarifications((prev) =>
      prev.map((q, i) => (i === index ? { ...q, answer: sanitizeNoCryptoText(answer), skipped: false } : q)),
    );
    setCustomAnswer('');
    if (index < clarifications.length - 1) {
      setActiveQIndex(index + 1);
    }
  };

  const skipQuestion = (index: number) => {
    setClarifications((prev) =>
      prev.map((q, i) => (i === index ? { ...q, skipped: true } : q)),
    );
    if (index < clarifications.length - 1) {
      setActiveQIndex(index + 1);
    }
  };

  const selectedEntity = useMemo(
    () => belief.entities.find((e) => e.id === selectedNodeId) ?? belief.entities[0] ?? null,
    [belief.entities, selectedNodeId],
  );

  const handleAddAttribute = () => {
    if (!selectedEntity) return;
    const name = sanitizeNoCryptoText(newAttrName);
    const value = sanitizeNoCryptoText(newAttrValue);
    if (!name || !value) return;
    setBelief((prev) => ({
      ...prev,
      entities: prev.entities.map((e) =>
        e.id === selectedEntity.id
          ? { ...e, attributes: [...e.attributes, { name, value, byUser: true }] }
          : e,
      ),
    }));
    setNewAttrName('');
    setNewAttrValue('');
  };

  const handleCopyAdvice = async () => {
    if (!advice) return;
    const text = [
      advice.title,
      advice.summary,
      '',
      ...advice.recommendations.map((r) => `- ${r}`),
      ...(advice.risks.length ? ['', ...advice.risks.map((r) => `! ${r}`)] : []),
      ...(advice.nextSteps.length ? ['', ...advice.nextSteps.map((s) => `-> ${s}`)] : []),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAdvice(true);
      window.setTimeout(() => setCopiedAdvice(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts.
    }
  };

  const handleExportHistory = () => {
    const blob = new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cocreator-history-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // A brief that mirrors the chat is not sent back: Miko already has those turns.
  const partnerPayload =
    refinedDraft || (followingChat ? (advice?.summary ?? '') : sanitizeNoCryptoText(prompt));

  const handleUseChatAsBrief = () => {
    setPromptTouched(false);
    setRefinedDraft(null);
    setPrompt(autoBrief);
    const nextBelief = buildLocalBeliefState(autoBrief, mode, language);
    setBelief(nextBelief);
    setSelectedNodeId(nextBelief.entities[0]?.id ?? '');
    setAdvice(null);
  };

  const showSyncStrip = syncedChat.length > 0 || Boolean(onSendToPartner);

  const nodeCoords = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    belief.entities.forEach((entity, idx) => {
      map.set(entity.id, NODE_POSITIONS[idx] ?? { x: 160 + (idx % 2) * 280, y: 60 + Math.floor(idx / 2) * 110 });
    });
    return map;
  }, [belief.entities]);

  return (
    <section className="cocreator-section" id="proactive-cocreator" aria-label={strings.title}>
      <div className="cocreator-card">
        <div className="cocreator-header">
          <div className="cocreator-title-group">
            <h2 className="cocreator-title">{strings.title}</h2>
            <p className="cocreator-subtitle">{strings.subtitle}</p>
          </div>
          <div className="cocreator-header-actions">
            {projects && (
              <button
                type="button"
                className="cc-btn"
                onClick={() => {
                  void projects.refresh();
                  setProjectsOpen(true);
                }}
              >
                {projectStrings.heading} ({projects.projects.length})
              </button>
            )}
            <button
              type="button"
              className="cc-btn"
              onClick={() => setHistoryOpen(true)}
            >
              {strings.historyBtn} ({history.length})
            </button>
            {onSendToPartner && (
              <button
                type="button"
                className="cc-btn cc-btn--accent"
                disabled={!partnerPayload || Boolean(liveStatus?.thinking)}
                onClick={() => onSendToPartner(partnerPayload)}
              >
                {strings.sendToPartnerBtn}
              </button>
            )}
          </div>
        </div>

        {showSyncStrip && (
          <div className="cc-sync-strip" role="note" aria-label={strings.syncTitle}>
            <div className="cc-sync-head">
              <span className="cc-sync-title">{strings.syncTitle}</span>
              <span className="cc-sync-tags">
                {liveStatus?.label && <span className="cc-status-tag">{liveStatus.label}</span>}
                {syncedChat.length > 0 && (
                  <span className="cc-status-tag cc-status-tag--ok">
                    {strings.syncChatBadge(syncedChat.length)}
                  </span>
                )}
              </span>
            </div>
            <p className="cc-sync-hint">{strings.syncHint}</p>
            {syncedChat.length > 0 || liveStatus?.interim ? (
              <>
                <ul
                  ref={chatListRef}
                  className="cc-sync-chat"
                  tabIndex={0}
                  aria-label={strings.syncTitle}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    chatPinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
                  }}
                >
                  {syncedChat.map((turn, idx) => (
                    <li key={turn.id ?? idx} className={`cc-sync-turn cc-sync-turn--${turn.role}`}>
                      <span className="cc-sync-who">
                        {turn.role === 'user' ? strings.syncYouLabel : 'Miko'}
                      </span>
                      <span className="cc-sync-text">{turn.text}</span>
                    </li>
                  ))}
                  {liveStatus?.interim && (
                    <li className="cc-sync-turn cc-sync-turn--user cc-sync-turn--pending">
                      <span className="cc-sync-who">{strings.syncYouLabel}</span>
                      <span className="cc-sync-text">{liveStatus.interim}</span>
                    </li>
                  )}
                  {liveStatus?.thinking && (
                    <li className="cc-sync-turn cc-sync-turn--assistant cc-sync-turn--pending">
                      <span className="cc-sync-who">Miko</span>
                      <span className="cc-sync-text">{liveStatus.label}</span>
                    </li>
                  )}
                </ul>
                {canFollowChat && promptTouched && (
                  <div className="cc-sync-actions">
                    <button
                      type="button"
                      className="cc-btn cc-btn--xs"
                      onClick={handleUseChatAsBrief}
                    >
                      {strings.syncFromChatBtn}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="cc-sync-empty">{strings.chatEmptyHint}</p>
            )}
          </div>
        )}

        <div className="cocreator-controls-row">
          <div className="cc-mode-tabs" role="tablist" aria-label="Co-Creator mode">
            {CO_CREATOR_MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={`cc-mode-tab ${mode === m ? 'cc-mode-tab--active' : ''}`}
                onClick={() => handleModeChange(m)}
              >
                {strings.modes[m]}
              </button>
            ))}
          </div>

          <label className="cc-proactive-control">
            <span>{strings.proactivenessLabel}</span>
            <select
              className="cc-select"
              value={proactiveness}
              onChange={(e) => setProactiveness(e.target.value as Proactiveness)}
            >
              {(['low', 'medium', 'high'] as const).map((level) => (
                <option key={level} value={level}>
                  {strings.proactivenessLevels[level]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="cc-brief-box">
          <div className="cc-brief-head">
            <label className="cc-brief-label" htmlFor="cocreator-brief-input">
              {strings.briefLabel}
            </label>
            {followingChat && (
              <span className="cc-status-tag cc-status-tag--ok">{strings.syncFollowTag}</span>
            )}
          </div>
          <textarea
            id="cocreator-brief-input"
            className="cc-textarea"
            rows={3}
            value={prompt}
            placeholder={strings.briefPlaceholder}
            onChange={(e) => editBrief(e.target.value)}
          />
          <BriefProposalReview
            language={language}
            proposal={briefProposal}
            current={{ mode, prompt, promptTouched, refinedPrompt: refinedDraft }}
            onApply={editBrief}
            onRestore={restoreBrief}
            onDone={() => onBriefProposalDone?.()}
          />
          <div className="cc-brief-actions">
            <button
              type="button"
              className="cc-btn cc-btn--primary"
              disabled={analyzing || !prompt.trim()}
              onClick={() => void handleAnalyze()}
            >
              {analyzing ? strings.analyzingBtn : strings.analyzeBtn}
            </button>
            <button
              type="button"
              className="cc-btn"
              disabled={refining || !prompt.trim()}
              onClick={() => void handleRefine()}
            >
              {refining ? strings.refiningBtn : strings.refineBtn}
            </button>
            <button
              type="button"
              className="cc-btn cc-btn--accent"
              disabled={advising || !prompt.trim()}
              onClick={() => void handleGetAdvice()}
            >
              {advising ? strings.advisingBtn : strings.adviceBtn}
            </button>
          </div>
        </div>

        <div className="cc-main-grid">
          <div className="cc-pane">
            <div className="cc-pane-tabs" role="tablist" aria-label="Analysis tools">
              {(['clarify', 'graph', 'attributes'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={toolTab === tab}
                  className={`cc-pane-tab ${toolTab === tab ? 'cc-pane-tab--active' : ''}`}
                  onClick={() => setToolTab(tab)}
                >
                  {strings.tabs[tab]}
                </button>
              ))}
            </div>

            {toolTab === 'clarify' && (
              <div className="cc-clarify-wrap">
                {clarifications.length === 0 ? (
                  <p className="cc-empty-hint">{strings.clarifyEmpty}</p>
                ) : activeQuestion ? (
                  <div className="cc-question-block">
                    <div className="cc-q-meta">
                      <span className="cc-mono">
                        {strings.questionProgress(activeQIndex + 1, clarifications.length)}
                      </span>
                      {activeQuestion.answer && !activeQuestion.skipped && (
                        <span className="cc-status-tag cc-status-tag--ok">{strings.answeredTag}</span>
                      )}
                      {activeQuestion.skipped && (
                        <span className="cc-status-tag cc-status-tag--warn">{strings.skippedTag}</span>
                      )}
                    </div>
                    <h3 className="cc-q-text">{activeQuestion.question}</h3>
                    <div className="cc-q-options">
                      {activeQuestion.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className={`cc-option-btn ${activeQuestion.answer === opt ? 'cc-option-btn--selected' : ''}`}
                          onClick={() => setQuestionAnswer(activeQIndex, opt)}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                    <div className="cc-q-custom">
                      <input
                        type="text"
                        className="cc-input"
                        value={customAnswer}
                        placeholder={strings.customAnswerPlaceholder}
                        onChange={(e) => setCustomAnswer(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && customAnswer.trim()) {
                            setQuestionAnswer(activeQIndex, customAnswer);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs"
                        disabled={!customAnswer.trim()}
                        onClick={() => setQuestionAnswer(activeQIndex, customAnswer)}
                      >
                        {strings.saveAnswerBtn}
                      </button>
                    </div>
                    <div className="cc-q-nav">
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs"
                        disabled={activeQIndex <= 0}
                        onClick={() => setActiveQIndex((i) => Math.max(0, i - 1))}
                      >
                        {strings.prevBtn}
                      </button>
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs"
                        onClick={() => skipQuestion(activeQIndex)}
                      >
                        {strings.skipBtn}
                      </button>
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs"
                        disabled={activeQIndex >= clarifications.length - 1}
                        onClick={() => setActiveQIndex((i) => Math.min(clarifications.length - 1, i + 1))}
                      >
                        {strings.nextBtn}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {toolTab === 'graph' && (
              <div className="cc-graph-wrap">
                <p className="cc-graph-hint">{strings.graphHint}</p>
                <svg className="cc-graph-svg" viewBox="0 0 600 265" role="img" aria-label={strings.tabs.graph}>
                  {belief.relationships.map((rel) => {
                    const src = nodeCoords.get(rel.source);
                    const tgt = nodeCoords.get(rel.target);
                    if (!src || !tgt) return null;
                    const mx = (src.x + tgt.x) / 2;
                    const my = (src.y + tgt.y) / 2;
                    return (
                      <g key={rel.id}>
                        <line
                          className="cc-edge-line"
                          x1={src.x}
                          y1={src.y}
                          x2={tgt.x}
                          y2={tgt.y}
                        />
                        <text className="cc-edge-label" x={mx} y={my - 6} textAnchor="middle">
                          {rel.label}
                        </text>
                      </g>
                    );
                  })}
                  {belief.entities.map((entity) => {
                    const pos = nodeCoords.get(entity.id);
                    if (!pos) return null;
                    const selected = entity.id === selectedEntity?.id;
                    return (
                      <g
                        key={entity.id}
                        className={`cc-node ${selected ? 'cc-node--selected' : ''}`}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        onClick={() => setSelectedNodeId(entity.id)}
                      >
                        <rect x={-96} y={-28} width={192} height={56} rx={12} />
                        <text className="cc-node-kind" x={0} y={-8} textAnchor="middle">
                          {entity.kind.toUpperCase()}
                        </text>
                        <text className="cc-node-name" x={0} y={13} textAnchor="middle">
                          {entity.name.length > 22 ? `${entity.name.slice(0, 20)}…` : entity.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {selectedEntity && (
                  <div className="cc-node-inspector">
                    <div className="cc-node-inspector-title">
                      {strings.selectedNodeLabel}: <strong>{selectedEntity.name}</strong>
                    </div>
                    <ul className="cc-attr-list">
                      {selectedEntity.attributes.map((attr, idx) => (
                        <li key={`${attr.name}-${idx}`}>
                          <span className="cc-attr-name">{attr.name}</span>
                          <span className="cc-attr-val">{attr.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {toolTab === 'attributes' && (
              <div className="cc-attrs-wrap">
                {selectedEntity && (
                  <>
                    <div className="cc-entity-selector">
                      {belief.entities.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          className={`cc-filter-btn ${e.id === selectedEntity.id ? 'cc-filter-btn--active' : ''}`}
                          onClick={() => setSelectedNodeId(e.id)}
                        >
                          {e.name}
                        </button>
                      ))}
                    </div>
                    <ul className="cc-attr-list">
                      {selectedEntity.attributes.map((attr, idx) => (
                        <li key={`${attr.name}-${idx}`}>
                          <span className="cc-attr-name">{attr.name}</span>
                          <span className="cc-attr-val">{attr.value}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="cc-attr-form">
                      <input
                        type="text"
                        className="cc-input"
                        value={newAttrName}
                        placeholder={strings.attrNamePlaceholder}
                        onChange={(e) => setNewAttrName(e.target.value)}
                      />
                      <input
                        type="text"
                        className="cc-input"
                        value={newAttrValue}
                        placeholder={strings.attrValuePlaceholder}
                        onChange={(e) => setNewAttrValue(e.target.value)}
                      />
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs cc-btn--accent"
                        disabled={!newAttrName.trim() || !newAttrValue.trim()}
                        onClick={handleAddAttribute}
                      >
                        {strings.addAttributeBtn}
                      </button>
                    </div>
                  </>
                )}

                <div className="cc-rels-block">
                  <div className="cc-section-mini-title">{strings.relationshipsLabel}</div>
                  <ul className="cc-rel-list">
                    {belief.relationships.map((rel) => {
                      const src = belief.entities.find((e) => e.id === rel.source)?.name ?? rel.source;
                      const tgt = belief.entities.find((e) => e.id === rel.target)?.name ?? rel.target;
                      return (
                        <li key={rel.id}>
                          <span>{src}</span>
                          <span className="cc-rel-arrow">→ {rel.label} →</span>
                          <span>{tgt}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}
          </div>

          <div className="cc-pane cc-advice-pane">
            <div className="cc-advice-header">
              <h3 className="cc-advice-title">{strings.adviceHeading}</h3>
              {advice && (
                <div className="cc-advice-tools">
                  <span className="cc-engine-tag">{strings.engineLabels[advice.engine]}</span>
                  <button type="button" className="cc-btn cc-btn--xs" onClick={() => void handleCopyAdvice()}>
                    {copiedAdvice ? strings.copiedLabel : strings.copyAdviceBtn}
                  </button>
                </div>
              )}
            </div>

            {!advice ? (
              <div className="cc-advice-empty">
                <p>{strings.adviceEmpty}</p>
                <p className="cc-advice-belief-summary">{belief.summary}</p>
              </div>
            ) : (
              <div className="cc-advice-content">
                <div className="cc-advice-card-title">{advice.title}</div>
                <p className="cc-advice-summary">{advice.summary}</p>

                <div className="cc-advice-group">
                  <h4>{strings.adviceRecommendations}</h4>
                  <ul>
                    {advice.recommendations.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>

                {advice.risks.length > 0 && (
                  <div className="cc-advice-group cc-advice-group--warn">
                    <h4>{strings.adviceRisks}</h4>
                    <ul>
                      {advice.risks.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {advice.nextSteps.length > 0 && (
                  <div className="cc-advice-group">
                    <h4>{strings.adviceNextSteps}</h4>
                    <ul>
                      {advice.nextSteps.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {mode === 'game-portal' && (
          <GamePortalPanel
            strings={strings.ops}
            onApplyToPrompt={(snippet) => editBrief(`${prompt.trim()}\n${snippet}`)}
          />
        )}
      </div>

      {/* Review Refined Brief dialog */}
      <dialog
        ref={reviewDialogRef}
        className="cc-dialog"
        onCancel={() => setReviewOpen(false)}
      >
        <div className="cc-dialog-header">
          <h3>{strings.reviewModalTitle}</h3>
          <button type="button" className="cc-btn cc-btn--xs" onClick={() => setReviewOpen(false)}>
            {strings.closeBtn}
          </button>
        </div>
        <div className="cc-diff-grid">
          <div className="cc-diff-col">
            <div className="cc-section-mini-title">{strings.reviewOriginalLabel}</div>
            <pre className="cc-diff-box">{prompt}</pre>
          </div>
          <div className="cc-diff-col">
            <div className="cc-section-mini-title">{strings.reviewRefinedLabel}</div>
            <pre className="cc-diff-box cc-diff-box--accent">{refinedDraft || ''}</pre>
          </div>
        </div>
        <div className="cc-dialog-footer">
          <button type="button" className="cc-btn" onClick={() => setReviewOpen(false)}>
            {strings.closeBtn}
          </button>
          <button
            type="button"
            className="cc-btn cc-btn--accent"
            onClick={() => {
              if (refinedDraft) editBrief(refinedDraft);
              setReviewOpen(false);
            }}
          >
            {strings.applyBriefBtn}
          </button>
        </div>
      </dialog>

      {/* Session History dialog */}
      <dialog
        ref={historyDialogRef}
        className="cc-dialog"
        onCancel={() => setHistoryOpen(false)}
      >
        <div className="cc-dialog-header">
          <h3>{strings.historyModalTitle}</h3>
          <div className="cc-dialog-header-actions">
            {history.length > 0 && (
              <>
                <button type="button" className="cc-btn cc-btn--xs" onClick={handleExportHistory}>
                  {strings.exportJsonBtn}
                </button>
                <button
                  type="button"
                  className="cc-btn cc-btn--xs"
                  onClick={() => {
                    setHistory([]);
                    persistHistory([]);
                  }}
                >
                  {strings.clearAllBtn}
                </button>
              </>
            )}
            <button type="button" className="cc-btn cc-btn--xs" onClick={() => setHistoryOpen(false)}>
              {strings.closeBtn}
            </button>
          </div>
        </div>
        {history.length === 0 ? (
          <p className="cc-empty-hint">{strings.historyEmpty}</p>
        ) : (
          <ul className="cc-history-list">
            {history.map((item) => (
              <li key={item.id} className="cc-history-item">
                <div className="cc-history-meta">
                  <span className="cc-badge">{strings.modes[item.mode]}</span>
                  <span className="cc-mono cc-muted-sm">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="cc-history-prompt">{item.prompt}</p>
                <div className="cc-history-actions">
                  <button
                    type="button"
                    className="cc-btn cc-btn--xs cc-btn--accent"
                    onClick={() => {
                      subjectRef.current += 1;
                      setMode(item.mode);
                      setPromptTouched(true);
                      setPrompt(item.prompt);
                      setBelief(item.belief);
                      setSelectedNodeId(item.belief.entities[0]?.id ?? '');
                      setClarifications(item.clarifications);
                      setAdvice(item.advice);
                      setRefinedDraft(item.refinedPrompt);
                      setHistoryOpen(false);
                    }}
                  >
                    {strings.restoreBtn}
                  </button>
                  <button
                    type="button"
                    className="cc-btn cc-btn--xs"
                    onClick={() => {
                      setHistory((prev) => {
                        const next = prev.filter((x) => x.id !== item.id);
                        persistHistory(next);
                        return next;
                      });
                    }}
                  >
                    {strings.deleteBtn}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </dialog>

      {/* Saved Projects dialog */}
      <dialog
        ref={projectsDialogRef}
        className="cc-dialog cc-projects-dialog"
        onCancel={() => setProjectsOpen(false)}
      >
        <div className="cc-dialog-header">
          <div>
            <h3>{projectStrings.heading}</h3>
            {projectId && projectName && (
              <p className="cc-projects-current">
                <span className="cc-badge cc-badge--ok">{projectStrings.activeTag}</span>
                <span>{projectName}</span>
              </p>
            )}
          </div>
          <div className="cc-dialog-header-actions">
            <button
              type="button"
              className="cc-btn cc-btn--xs"
              onClick={() => setProjectsOpen(false)}
            >
              {strings.closeBtn}
            </button>
          </div>
        </div>
        <p className="cc-empty-hint">{projectStrings.subtitle}</p>
        {!projects || projects.projects.length === 0 ? (
          <p className="cc-empty-hint">{projectStrings.empty}</p>
        ) : (
          <ul className="cc-history-list">
            {projects.projects.map((item) => (
              <li key={item.id} className="cc-history-item cc-project-item">
                <div className="cc-history-meta">
                  <span className="cc-badge">
                    {item.kind === 'session'
                      ? strings.modes[item.mode]
                      : projectStrings.draftTag}
                  </span>
                  <span className="cc-muted-sm cc-mono">
                    {item.status === 'active' ? projectStrings.activeTag : projectStrings.endedTag}
                  </span>
                </div>
                {renamingId === item.id ? (
                  <form
                    className="cc-project-rename"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!renameDraft.trim()) return;
                      void projects.renameProject(item.id, renameDraft);
                      setRenamingId(null);
                    }}
                  >
                    <input
                      type="text"
                      className="cc-input"
                      aria-label={projectStrings.renameInputLabel}
                      value={renameDraft}
                      maxLength={80}
                      onChange={(e) => setRenameDraft(e.target.value)}
                    />
                    <button type="submit" className="cc-btn cc-btn--xs cc-btn--accent">
                      {projectStrings.saveRenameBtn}
                    </button>
                    <button
                      type="button"
                      className="cc-btn cc-btn--xs"
                      onClick={() => setRenamingId(null)}
                    >
                      {projectStrings.cancelRenameBtn}
                    </button>
                  </form>
                ) : (
                  <>
                    <p className="cc-history-prompt cc-project-name">{item.name}</p>
                    <p className="cc-muted-sm">{item.prompt}</p>
                    <div className="cc-project-meta">
                      <span>{projectStrings.historyMeta(item.pinCount, item.takeawayCount)}</span>
                      <span>{projectStrings.updatedMeta(new Date(item.updatedAt).toLocaleString())}</span>
                    </div>
                    <div className="cc-history-actions">
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs cc-btn--accent"
                        onClick={() => {
                          onOpenProject?.(item.id);
                          setProjectsOpen(false);
                        }}
                      >
                        {projectStrings.openBtn}
                      </button>
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs"
                        onClick={() => {
                          setRenamingId(item.id);
                          setRenameDraft(item.name);
                        }}
                      >
                        {projectStrings.renameBtn}
                      </button>
                      <button
                        type="button"
                        className="cc-btn cc-btn--xs cc-btn--danger"
                        onClick={() => {
                          void projects.removeProject(item.id);
                        }}
                      >
                        {projectStrings.deleteBtn}
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </section>
  );
});
