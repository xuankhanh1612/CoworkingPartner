/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Before/after review of a brief change proposed by Miko, with undo. Nothing
// changes in the brief until the user presses Apply here.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  canUndoBrief,
  diffBriefs,
  isBriefProposalStale,
  pushBriefUndo,
  type BriefBase,
  type BriefProposal,
  type BriefSnapshot,
  type BriefUndoStep,
  type DiffPart,
} from '../lib/briefProposal.ts';
import { getBriefProposalStrings } from '../lib/briefProposalI18n.ts';
import type { LanguageCode } from '../lib/languages.js';
import './BriefProposalReview.css';

export interface BriefProposalReviewProps {
  language: LanguageCode;
  proposal: BriefProposal | null;
  current: BriefBase & BriefSnapshot;
  onApply: (text: string) => void;
  onRestore: (before: BriefSnapshot, applied: string) => void;
  /** The proposal is dealt with, applied or not. */
  onDone: () => void;
}

function DiffText({ parts, as: Tag }: { parts: DiffPart[]; as: 'del' | 'ins' }) {
  return (
    <>
      {parts.map((part, i) => (part.changed ? <Tag key={i}>{part.text}</Tag> : part.text))}
    </>
  );
}

export function BriefProposalReview({
  language,
  proposal,
  current,
  onApply,
  onRestore,
  onDone,
}: BriefProposalReviewProps) {
  const strings = getBriefProposalStrings(language);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const undoRef = useRef<HTMLButtonElement | null>(null);
  const [undoSteps, setUndoSteps] = useState<BriefUndoStep[]>([]);
  const [cardVisible, setCardVisible] = useState(true);
  const proposalId = proposal?.id ?? null;

  const diff = useMemo(
    () => (proposal ? diffBriefs(current.prompt, proposal.text) : null),
    [current.prompt, proposal],
  );
  const stale = proposal ? isBriefProposalStale(proposal.base, current) : false;
  const canUndo = canUndoBrief(undoSteps, current);

  // The user is usually looking at Miko, above: point at the card until seen.
  useEffect(() => {
    const card = cardRef.current;
    if (!proposalId || !card) {
      setCardVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setCardVisible(entries.at(-1)?.isIntersecting ?? true),
      { rootMargin: '0px 0px -80px 0px' },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [proposalId]);

  const focusBrief = () => {
    // Not on touch screens, where it would open the keyboard.
    if (window.matchMedia('(pointer: coarse)').matches) return;
    document.getElementById('cocreator-brief-input')?.focus({ preventScroll: true });
  };

  const handleApply = () => {
    if (!proposal) return;
    setUndoSteps((prev) => pushBriefUndo(prev, current, proposal.text));
    onApply(proposal.text);
    onDone();
    requestAnimationFrame(() => undoRef.current?.focus({ preventScroll: true }));
  };

  const handleUndo = () => {
    const last = undoSteps.at(-1);
    if (!last || !canUndo) return;
    setUndoSteps((prev) => prev.slice(0, -1));
    onRestore(last.before, last.applied);
    focusBrief();
  };

  const handleShow = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cardRef.current?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    cardRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <div role="status" className="brief-proposal-status">
        {canUndo && (
          <div className="brief-proposal-applied">
            <span>{strings.appliedMsg}</span>
            <button ref={undoRef} type="button" className="cc-btn cc-btn--xs" onClick={handleUndo}>
              {strings.undoBtn}
            </button>
          </div>
        )}
      </div>

      {proposal && diff && (
        <div
          ref={cardRef}
          className="brief-proposal"
          role="group"
          aria-labelledby="brief-proposal-title"
          tabIndex={-1}
        >
          <h3 id="brief-proposal-title" className="brief-proposal-title">
            {strings.title}
          </h3>
          <p className={`brief-proposal-hint ${stale ? 'brief-proposal-hint--warn' : ''}`}>
            {stale ? strings.staleHint : strings.hint}
            {!current.promptTouched && ` ${strings.followHint}`}
          </p>
          <div className="brief-proposal-grid">
            <div className="brief-proposal-col">
              <div className="brief-proposal-label">{strings.beforeLabel}</div>
              <div className="brief-proposal-text" tabIndex={0} aria-label={strings.beforeLabel} role="region">
                <DiffText parts={diff.before} as="del" />
              </div>
            </div>
            <div className="brief-proposal-col">
              <div className="brief-proposal-label">{strings.afterLabel}</div>
              <div className="brief-proposal-text" tabIndex={0} aria-label={strings.afterLabel} role="region">
                <DiffText parts={diff.after} as="ins" />
              </div>
            </div>
          </div>
          <div className="brief-proposal-actions">
            <button type="button" className="cc-btn cc-btn--accent" onClick={handleApply}>
              {stale ? strings.applyAnywayBtn : strings.applyBtn}
            </button>
            <button
              type="button"
              className="cc-btn"
              onClick={() => {
                onDone();
                focusBrief();
              }}
            >
              {strings.dismissBtn}
            </button>
          </div>
        </div>
      )}

      {createPortal(
        <div className="brief-proposal-notice" role="status">
          {proposal && !cardVisible && (
            <button type="button" className="cc-btn cc-btn--accent" onClick={handleShow}>
              {strings.noticeText}
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
