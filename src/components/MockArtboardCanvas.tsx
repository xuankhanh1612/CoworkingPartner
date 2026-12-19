/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Crisp mock design workspace rendered ONLY when ?qa= preview mode is active
// so automated visual audits inspect a genuine 16:9 design canvas inside the artboard.

import React, { useEffect, useRef } from 'react';

export type MockCanvasVariant = 'pricing-card' | 'type-scale' | 'mobile-nav';

export function drawMockDesignCanvas(
  canvas: HTMLCanvasElement,
  variant: MockCanvasVariant = 'pricing-card'
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;

  // Figma-like dark workspace backdrop
  ctx.fillStyle = '#1E1E22';
  ctx.fillRect(0, 0, w, h);

  // Subtle top toolbar
  ctx.fillStyle = '#2A2A2F';
  ctx.fillRect(0, 0, w, 44);
  ctx.fillStyle = '#3B3B42';
  ctx.fillRect(0, 44, w, 1);

  // Left layers sidebar
  ctx.fillStyle = '#25252A';
  ctx.fillRect(0, 45, 224, h - 45);
  ctx.fillStyle = '#383840';
  ctx.fillRect(224, 45, 1, h - 45);

  // Right inspector sidebar
  ctx.fillStyle = '#25252A';
  ctx.fillRect(w - 248, 45, 248, h - 45);
  ctx.fillStyle = '#383840';
  ctx.fillRect(w - 248, 45, 1, h - 45);

  // Toolbar file title
  ctx.fillStyle = '#E5E7EB';
  ctx.font = '600 14px Geologica, sans-serif';
  const docTitle =
    variant === 'pricing-card'
      ? 'Billing / Plan Cards v4'
      : variant === 'type-scale'
        ? 'Design System / Type Scale'
        : 'Navigation / Compact Header';
  ctx.fillText(docTitle, 24, 27);

  // Left sidebar layers
  const layers =
    variant === 'pricing-card'
      ? ['Frame / Pricing Grid', '  Card / Starter', '  Card / Pro (Selected)', '    Title 600', '    Price 600', '    Feature List', '    CTA Button']
      : variant === 'type-scale'
        ? ['Frame / Type Ramp', '  Display 56 / 1.04', '  Heading 22 / 1.45', '  Body 16 / 1.55', '  Label 14 / 1.3']
        : ['Frame / Header Bar', '  Wordmark', '  Nav Links', '  Primary Action'];

  layers.forEach((item, i) => {
    const y = 76 + i * 32;
    if (i === 2) {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
      ctx.fillRect(8, y - 20, 208, 28);
      ctx.fillStyle = '#93C5FD';
    } else {
      ctx.fillStyle = '#A1A1AA';
    }
    ctx.font = '500 13px Geologica, sans-serif';
    ctx.fillText(item, 20, y);
  });

  // Right inspector properties
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '600 13px Geologica, sans-serif';
  ctx.fillText('Typography', w - 224, 80);

  const props =
    variant === 'pricing-card'
      ? [
          ['Family', 'Geologica'],
          ['Weight', '600 SemiBold'],
          ['Size', '28 / 36'],
          ['Spacing', '24px padding'],
          ['Radius', '12px'],
        ]
      : [
          ['Scale', '1.25 Major Third'],
          ['Line', '1.45'],
          ['Tracking', '-0.02em'],
          ['Contrast', '14.8 : 1'],
        ];

  props.forEach(([k, v], i) => {
    const y = 114 + i * 34;
    ctx.fillStyle = '#8E8E98';
    ctx.font = '400 12px Geologica, sans-serif';
    ctx.fillText(k, w - 224, y);
    ctx.fillStyle = '#F4F4F5';
    ctx.font = '500 13px Geologica, sans-serif';
    ctx.fillText(v, w - 140, y);
  });

  // Center artboard workspace
  const artX = 274;
  const artY = 92;
  const artW = w - 274 - 298;
  const artH = h - 140;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(artX, artY, artW, artH);

  // Selection outline on active component
  if (variant === 'pricing-card') {
    const cardW = Math.floor((artW - 96) / 2);
    const cardH = artH - 96;
    const leftX = artX + 36;
    const rightX = leftX + cardW + 24;
    const cardY = artY + 48;

    // Starter card
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(leftX, cardY, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 22px Geologica, sans-serif';
    ctx.fillText('Starter', leftX + 28, cardY + 52);
    ctx.font = '600 40px Geologica, sans-serif';
    ctx.fillText('$19', leftX + 28, cardY + 110);
    ctx.fillStyle = '#64748B';
    ctx.font = '400 15px Geologica, sans-serif';
    ctx.fillText('per seat / month', leftX + 108, cardY + 110);

    ['Up to 5 projects', 'Shared components', 'Version history (30 days)'].forEach((f, idx) => {
      ctx.fillStyle = '#334155';
      ctx.font = '400 15px Geologica, sans-serif';
      ctx.fillText(`•  ${f}`, leftX + 28, cardY + 168 + idx * 34);
    });

    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.roundRect(leftX + 28, cardY + cardH - 72, cardW - 56, 44, 8);
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 15px Geologica, sans-serif';
    ctx.fillText('Choose Starter', leftX + 28 + 64, cardY + cardH - 45);

    // Pro card (selected with Figma blue bounds)
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(rightX, cardY, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rightX - 6, cardY - 6, cardW + 12, cardH + 12);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 22px Geologica, sans-serif';
    ctx.fillText('Studio Pro', rightX + 28, cardY + 52);
    ctx.font = '600 40px Geologica, sans-serif';
    ctx.fillText('$49', rightX + 28, cardY + 110);
    ctx.fillStyle = '#64748B';
    ctx.font = '400 15px Geologica, sans-serif';
    ctx.fillText('per seat / month', rightX + 112, cardY + 110);

    ['Unlimited projects', 'Design tokens sync', 'Live review sessions'].forEach((f, idx) => {
      ctx.fillStyle = '#0F172A';
      ctx.font = '400 15px Geologica, sans-serif';
      ctx.fillText(`•  ${f}`, rightX + 28, cardY + 168 + idx * 34);
    });

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(rightX + 28, cardY + cardH - 72, cardW - 56, 44, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 15px Geologica, sans-serif';
    ctx.fillText('Start Studio Pro', rightX + 28 + 56, cardY + cardH - 45);
  } else if (variant === 'type-scale') {
    const samples = [
      { label: 'Display 48', size: 44, weight: 600, text: 'Ship clear hierarchy' },
      { label: 'Heading 24', size: 24, weight: 600, text: 'One primary action per frame' },
      { label: 'Body 16', size: 17, weight: 400, text: 'Readable line lengths stay near 60 characters.' },
      { label: 'Label 14', size: 14, weight: 500, text: 'Updated 4 minutes ago · 3 reviewers' },
    ];
    let y = artY + 96;
    for (const s of samples) {
      ctx.fillStyle = '#64748B';
      ctx.font = '500 13px Geologica, sans-serif';
      ctx.fillText(s.label, artX + 40, y - s.size + 10);
      ctx.fillStyle = '#0F172A';
      ctx.font = `${s.weight} ${s.size}px Geologica, sans-serif`;
      ctx.fillText(s.text, artX + 150, y);
      y += s.size + 52;
    }
  } else {
    // Compact header variant
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(artX + 36, artY + 60, artW - 72, 68);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 20px Geologica, sans-serif';
    ctx.fillText('Acme Studio', artX + 64, artY + 101);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 15px Geologica, sans-serif';
    ctx.fillText('Work    Pricing    Docs', artX + 250, artY + 100);
    ctx.fillStyle = '#F2D64B';
    ctx.beginPath();
    ctx.roundRect(artX + artW - 180, artY + 75, 118, 38, 8);
    ctx.fill();
    ctx.fillStyle = '#14200F';
    ctx.font = '600 14px Geologica, sans-serif';
    ctx.fillText('Get started', artX + artW - 160, artY + 99);

    ctx.fillStyle = '#334155';
    ctx.font = '600 26px Geologica, sans-serif';
    ctx.fillText('Spacing pass: 24px gap between nav items', artX + 40, artY + 210);
    ctx.fillStyle = '#64748B';
    ctx.font = '400 16px Geologica, sans-serif';
    ctx.fillText('Compare contrast and alignment against the card grid below.', artX + 40, artY + 248);
  }
}

export function createMockSnapshotDataUrl(variant: MockCanvasVariant): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  drawMockDesignCanvas(canvas, variant);
  return canvas.toDataURL('image/jpeg', 0.85);
}

interface MockArtboardCanvasProps {
  variant?: MockCanvasVariant;
}

export function MockArtboardCanvas({ variant = 'pricing-card' }: MockArtboardCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = 1280;
    canvas.height = 720;
    drawMockDesignCanvas(canvas, variant);
  }, [variant]);

  return <canvas ref={ref} className="artboard-video" aria-label="Shared screen preview" />;
}
