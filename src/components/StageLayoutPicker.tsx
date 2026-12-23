/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Chooser for the live stage arrangement.

import React from 'react';
import type { LanguageCode } from '../lib/languages.js';
import type { StageLayout } from '../lib/stageLayout.ts';
import { getStageLayoutStrings } from '../lib/stageLayoutI18n.ts';
import './StageLayoutPicker.css';

export interface StageLayoutPickerProps {
  language: LanguageCode;
  value: StageLayout;
  hasScreen: boolean;
  onChange: (layout: StageLayout) => void;
}

export function StageLayoutPicker({ language, value, hasScreen, onChange }: StageLayoutPickerProps) {
  const strings = getStageLayoutStrings(language);
  const layouts: StageLayout[] = hasScreen ? ['miko', 'duo', 'screen'] : ['miko', 'duo'];
  return (
    <div className="stage-layout-picker" role="group" aria-label={strings.group}>
      {layouts.map((layout) => (
        <button
          key={layout}
          type="button"
          className={`stage-layout-btn ${value === layout ? 'stage-layout-btn--active' : ''}`}
          aria-pressed={value === layout}
          onClick={() => onChange(layout)}
        >
          {strings.options[layout]}
        </button>
      ))}
    </div>
  );
}
