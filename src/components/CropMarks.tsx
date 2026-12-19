/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Four L-shaped crop marks (16px arms, 1.5px stroke) positioned 8px outside each artboard corner.

import React from 'react';

export type CropMarkState = 'idle' | 'flash' | 'paused';

interface CropMarksProps {
  state?: CropMarkState;
  hoverOnly?: boolean;
}

export function CropMarks({ state = 'idle', hoverOnly = false }: CropMarksProps) {
  const stateClass =
    state === 'flash'
      ? 'crop-marks--flash'
      : state === 'paused'
        ? 'crop-marks--paused'
        : '';

  return (
    <div
      className={`crop-marks ${stateClass} ${hoverOnly ? 'crop-marks--hover-only' : ''}`}
      aria-hidden="true"
    >
      <span className="crop-mark crop-mark--tl" />
      <span className="crop-mark crop-mark--tr" />
      <span className="crop-mark crop-mark--bl" />
      <span className="crop-mark crop-mark--br" />
    </div>
  );
}
