/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Face, upper-body, and arm pose tracker ported from mesh-avatar-studio-12.

const clamp = (value: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

const smoothstep = (a: number, b: number, value: number) => {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const angleDelta = (value: number, neutral: number) => ((value - neutral + 540) % 360) - 180;

export interface BodyPoint {
  x: number;
  y: number;
  visibility: number;
  presence?: number;
}

export interface BodyResult {
  shoulders: [BodyPoint, BodyPoint];
  hips: [BodyPoint, BodyPoint];
  aspect: number;
  elbows?: [BodyPoint, BodyPoint];
  wrists?: [BodyPoint, BodyPoint];
}

export interface FaceResult {
  body?: BodyResult | null;
  faceLandmarks: unknown[][];
  faceBlendshapes: { categories: { categoryName: string; score: number }[] }[];
  facialTransformationMatrixes: { data: number[] }[];
}

export interface RawFace {
  yaw: number;
  pitch: number;
  roll: number;
  shapes: Record<string, number>;
}

export interface TrackingOptions {
  bodyTracking?: boolean;
  armsTracking?: boolean;
  mirror: boolean;
  sensitivity: number;
  smoothing: number;
}

interface BodyNeutral {
  shoulderX: number;
  width: number;
  roll: number;
  hipX?: number;
}

const BODY_DEAD_ZONE = { shift: 0.04, roll: 2, hips: 0.04 };

const usable = (p: BodyPoint | undefined, threshold: number): p is BodyPoint =>
  Boolean(
    p &&
      [p.x, p.y, p.visibility, p.presence ?? 1].every(Number.isFinite) &&
      p.visibility >= threshold &&
      (p.presence ?? 1) >= 0.5
  );

function softDeadZone(value: number, threshold: number): number {
  if (!Number.isFinite(value)) return 0;
  const excess = Math.max(0, Math.abs(value) - threshold);
  return excess === 0 ? 0 : Math.sign(value) * excess * smoothstep(0, threshold, excess);
}

function readHips(body: BodyResult | null | undefined): number | undefined {
  if (
    !body ||
    !Number.isFinite(body.aspect) ||
    body.aspect <= 0 ||
    body.hips?.length !== 2 ||
    !body.hips.every((p) => usable(p, 0.65))
  ) {
    return undefined;
  }
  return ((body.hips[0].x + body.hips[1].x) / 2) * body.aspect;
}

function readBody(body: BodyResult | null | undefined): BodyNeutral | null {
  if (
    !body ||
    !Number.isFinite(body.aspect) ||
    body.aspect <= 0 ||
    body.shoulders?.length !== 2 ||
    !body.shoulders.every((p) => usable(p, 0.55))
  ) {
    return null;
  }
  const [a, b] = [...body.shoulders].sort((u, v) => u.x - v.x);
  const dx = (b.x - a.x) * body.aspect;
  const dy = b.y - a.y;
  const width = Math.hypot(dx, dy);
  if (width < 0.03) return null;
  const hipX = readHips(body);
  return {
    shoulderX: ((a.x + b.x) / 2) * body.aspect,
    width,
    roll: (Math.atan2(dy, dx) * 180) / Math.PI,
    ...(hipX !== undefined ? { hipX } : {}),
  };
}

class BodyPose {
  private body: BodyNeutral | null = null;
  private neutral: BodyNeutral | null = null;
  private seen = -Infinity;
  private weight = 0;
  private hipX: number | undefined;
  private hipSeen = -Infinity;
  private hipWeight = 0;
  private trusted = { shift: 0, roll: 0 };
  private params = { bodyAngleX: 0, bodyAngleZ: 0, weightShift: 0 };

  update(result: BodyResult | null, now: number) {
    this.body = readBody(result);
    this.seen = this.body ? now : -Infinity;
    if (!this.neutral && this.body) this.neutral = { ...this.body };
    const hipX = readHips(result);
    if (hipX !== undefined && this.neutral) {
      this.neutral.hipX ??= hipX;
      this.hipX = hipX;
      this.hipSeen = now;
    }
  }

  calibrate(now: number): boolean {
    if (!this.body || now - this.seen > 500) return false;
    this.neutral = { ...this.body };
    this.trusted = { shift: 0, roll: 0 };
    this.params = { bodyAngleX: 0, bodyAngleZ: 0, weightShift: 0 };
    return true;
  }

  reset() {
    this.body = null;
    this.neutral = null;
    this.seen = -Infinity;
    this.hipX = undefined;
    this.hipSeen = -Infinity;
    this.trusted = { shift: 0, roll: 0 };
    this.weight = 0;
    this.hipWeight = 0;
    this.params = { bodyAngleX: 0, bodyAngleZ: 0, weightShift: 0 };
  }

  sample(now: number, dt: number, options: TrackingOptions, armActivity = 0) {
    const shouldersActive =
      Boolean(options.bodyTracking) && Boolean(this.body) && Boolean(this.neutral) && now - this.seen <= 500;
    const alpha = 1 - Math.exp(-Math.max(0, dt) / 0.2);
    const hipsActive =
      Boolean(options.bodyTracking) &&
      Boolean(this.neutral) &&
      this.neutral!.hipX !== undefined &&
      this.hipX !== undefined &&
      now - this.hipSeen <= 500;

    this.weight += ((shouldersActive ? 1 : 0) - this.weight) * alpha;
    this.hipWeight += ((hipsActive ? 1 : 0) - this.hipWeight) * alpha;
    if (!shouldersActive && this.weight < 0.005) this.weight = 0;
    if (!hipsActive && this.hipWeight < 0.005) this.hipWeight = 0;

    const tau = clamp(options.smoothing, 0, 1) * 0.25;
    const a = tau <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / tau);

    if (shouldersActive && this.body && this.neutral) {
      const body = this.body;
      const neutral = this.neutral;
      const shift = (body.shoulderX - neutral.shoulderX) / neutral.width;
      const roll = body.roll - neutral.roll;
      const activity = clamp(armActivity, 0, 1);
      if (!activity) this.trusted = { shift, roll };

      const hipShift =
        body.hipX !== undefined && neutral.hipX !== undefined
          ? (body.hipX - neutral.hipX) / neutral.width
          : 0;
      const corroboration =
        shift * hipShift > 0
          ? smoothstep(0.04, 0.1, Math.abs(hipShift)) *
            (1 - smoothstep(0.04, 0.12, Math.abs(shift - hipShift)))
          : 0;

      const xHold = activity * (1 - corroboration);
      const effectiveShift = shift + (this.trusted.shift - shift) * xHold;
      const effectiveRoll = roll + (this.trusted.roll - roll) * activity;
      const gain = clamp(options.sensitivity, 0.25, 2) * (options.mirror ? -1 : 1);

      const targetX = clamp(softDeadZone(effectiveShift, BODY_DEAD_ZONE.shift) * gain * 20, -10, 10);
      const targetZ = clamp(softDeadZone(-effectiveRoll, BODY_DEAD_ZONE.roll) * gain, -10, 10);
      this.params.bodyAngleX += (targetX - this.params.bodyAngleX) * a;
      this.params.bodyAngleZ += (targetZ - this.params.bodyAngleZ) * a;
    }

    if (hipsActive && this.hipX !== undefined && this.neutral && this.neutral.hipX !== undefined) {
      const gain = clamp(options.sensitivity, 0.25, 2) * (options.mirror ? -1 : 1);
      const hipShift = (this.hipX - this.neutral.hipX) / this.neutral.width;
      const target = clamp(softDeadZone(hipShift, BODY_DEAD_ZONE.hips) * gain * 1.4, -1, 1);
      this.params.weightShift += (target - this.params.weightShift) * a;
    }

    return {
      active: this.weight > 0 || this.hipWeight > 0,
      weight: this.weight,
      hipWeight: this.hipWeight,
      params: this.params,
    };
  }
}

interface ArmChannel {
  value: number;
  neutral: number | null;
  seen: number;
  param: number;
  weight: number;
}

const createArmChannel = (): ArmChannel => ({
  value: 0,
  neutral: null,
  seen: -Infinity,
  param: 0,
  weight: 0,
});

function readArm(body: BodyResult | null, side: number, bodyRoll: number) {
  if (!body || !Number.isFinite(body.aspect) || body.aspect <= 0) return null;
  const shoulder = body.shoulders?.[side];
  const elbow = body.elbows?.[side];
  if (!usable(shoulder, 0.55) || !usable(elbow, 0.55)) return null;
  const ux = (elbow.x - shoulder.x) * body.aspect;
  const uy = elbow.y - shoulder.y;
  if (Math.hypot(ux, uy) < 0.025) return null;
  const upper = (Math.atan2(ux, uy) * 180) / Math.PI - bodyRoll;
  let bend: number | undefined;
  const wrist = body.wrists?.[side];
  if (usable(wrist, 0.5)) {
    const fx = (wrist.x - elbow.x) * body.aspect;
    const fy = wrist.y - elbow.y;
    const flen = Math.hypot(fx, fy);
    const ulen = Math.hypot(ux, uy);
    if (flen >= 0.02) {
      const cos = clamp((ux * fx + uy * fy) / (ulen * flen), -1, 1);
      bend = (Math.acos(cos) * 180) / Math.PI;
    }
  }
  return { upper, bend };
}

class ArmPose {
  private sides: ArmChannel[][] = [
    [createArmChannel(), createArmChannel()],
    [createArmChannel(), createArmChannel()],
  ];
  private roll = 0;

  update(body: BodyResult | null, now: number) {
    this.roll = readBody(body)?.roll ?? this.roll;
    this.sides.forEach((channels, side) => {
      const angles = readArm(body, side, this.roll);
      if (!angles) return;
      const values = [angles.upper, angles.bend];
      for (let i = 0; i < 2; i++) {
        const value = values[i];
        if (value === undefined) continue;
        const c = channels[i];
        c.value = value;
        c.seen = now;
        if (c.neutral === null) c.neutral = value;
      }
    });
  }

  calibrate(now: number): boolean {
    let available = false;
    for (const channels of this.sides) {
      for (const c of channels) {
        const visible = now - c.seen <= 500;
        c.neutral = visible ? c.value : null;
        c.param = 0;
        if (!visible) c.weight = 0;
        available = available || visible;
      }
    }
    return available;
  }

  reset() {
    this.sides = [
      [createArmChannel(), createArmChannel()],
      [createArmChannel(), createArmChannel()],
    ];
    this.roll = 0;
  }

  activity(now: number): number {
    let maxAct = 0;
    for (const channels of this.sides) {
      for (let i = 0; i < channels.length; i++) {
        const c = channels[i];
        if (c.neutral === null) continue;
        const confidence = Math.exp(-Math.max(0, now - c.seen - 500) / 200);
        const delta = Math.abs(i === 0 ? angleDelta(c.value, c.neutral) : c.value - c.neutral);
        maxAct = Math.max(
          maxAct,
          confidence * (i === 0 ? smoothstep(10, 30, delta) : smoothstep(15, 45, delta))
        );
      }
    }
    return maxAct;
  }

  sample(now: number, dt: number, options: TrackingOptions) {
    const params: Record<string, number> = {};
    const weights: Record<string, number> = {};
    let active = false;
    const fade = 1 - Math.exp(-Math.max(0, dt) / 0.2);
    const tau = clamp(options.smoothing, 0, 1) * 0.25;
    const smooth = tau <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / tau);
    const gain = clamp(options.sensitivity, 0.25, 2);

    for (let side = 0; side < this.sides.length; side++) {
      const channels = this.sides[side];
      const imageSide = (options.mirror ? side === 0 : side === 1) ? 'L' : 'R';
      for (let i = 0; i < channels.length; i++) {
        const c = channels[i];
        const visible =
          Boolean(options.bodyTracking) &&
          Boolean(options.armsTracking) &&
          c.neutral !== null &&
          now - c.seen <= 500;
        active = active || visible;
        c.weight += ((visible ? 1 : 0) - c.weight) * fade;
        if (!visible && c.weight < 0.005) c.weight = 0;
        if (visible && c.neutral !== null) {
          const target =
            i === 0
              ? clamp((angleDelta(c.value, c.neutral) * (side === 0 ? 1 : -1) * gain) / 45, -1, 1)
              : clamp(((c.value - c.neutral) * gain) / 150, 0, 0.75);
          c.param += (target - c.param) * smooth;
        }
        if (c.weight > 0) {
          const key = `${i === 0 ? 'armSwing' : 'elbowBend'}${imageSide}`;
          params[key] = c.param;
          weights[key] = c.weight;
        }
      }
    }
    return { active, params, weights };
  }
}

export const faceNeutral: Record<string, number> = {
  angleX: 0,
  angleY: 0,
  angleZ: 0,
  bodyAngleX: 0,
  bodyAngleZ: 0,
  eyeLOpen: 1,
  eyeROpen: 1,
  gazeX: 0,
  gazeY: 0,
  mouthOpen: 0,
  mouthForm: 0,
  browY: 0,
  eyeSmile: 0,
  eyeSmileL: 0,
};

export function readFace(result: FaceResult): RawFace | null {
  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  if (!result.faceLandmarks?.length || !matrix || matrix.length !== 16 || !matrix.every(Number.isFinite)) {
    return null;
  }
  const m = [...matrix];
  for (const offset of [0, 4, 8]) {
    const length = Math.hypot(m[offset], m[offset + 1], m[offset + 2]);
    if (length < 1e-6) return null;
    for (let i = 0; i < 3; i++) m[offset + i] /= length;
  }
  const degrees = 180 / Math.PI;
  return {
    yaw: Math.atan2(m[8], m[10]) * degrees,
    pitch: Math.asin(clamp(-m[9], -1, 1)) * degrees,
    roll: Math.atan2(m[1], m[5]) * degrees,
    shapes: Object.fromEntries(
      (result.faceBlendshapes?.[0]?.categories ?? []).map((shape) => [shape.categoryName, clamp(shape.score)])
    ),
  };
}

export function mapFace(
  face: RawFace,
  neutral: RawFace | null,
  options: TrackingOptions
): Record<string, number> {
  const s = (key: string) => face.shapes[key] ?? 0;
  const n = (key: string) => neutral?.shapes[key] ?? 0;
  const d = (key: string) => s(key) - n(key);
  const mean = (a: string, b: string) => (d(a) + d(b)) / 2;
  const mirror = options.mirror ? -1 : 1;
  const gain = clamp(options.sensitivity, 0.25, 2);
  const x = clamp(angleDelta(face.yaw, neutral?.yaw ?? 0) * gain * mirror, -30, 30);
  const y = clamp(-angleDelta(face.pitch, neutral?.pitch ?? 0) * gain, -30, 30);
  const z = clamp(angleDelta(face.roll, neutral?.roll ?? 0) * gain * mirror, -30, 30);
  const open = (side: string) => {
    const blink = s(`eyeBlink${side}`);
    return blink >= 0.85 ? 0 : clamp((1 - blink) / Math.max(0.2, 1 - n(`eyeBlink${side}`)), 0, 1.25);
  };
  const smile = clamp((mean('mouthSmileLeft', 'mouthSmileRight') + mean('cheekSquintLeft', 'cheekSquintRight')) * 0.3);
  return {
    angleX: x,
    angleY: y,
    angleZ: z,
    bodyAngleX: x * 0.2,
    bodyAngleZ: z * 0.2,
    eyeLOpen: open(options.mirror ? 'Right' : 'Left'),
    eyeROpen: open(options.mirror ? 'Left' : 'Right'),
    gazeX: clamp((d('eyeLookOutRight') - d('eyeLookInRight') + d('eyeLookInLeft') - d('eyeLookOutLeft')) * mirror, -1, 1),
    gazeY: clamp(mean('eyeLookUpLeft', 'eyeLookUpRight') - mean('eyeLookDownLeft', 'eyeLookDownRight'), -1, 1),
    mouthOpen: clamp(((d('jawOpen') - Math.max(0, d('mouthClose'))) * gain) / Math.max(0.2, 1 - n('jawOpen'))),
    mouthForm: clamp((d('mouthPucker') + d('mouthFunnel') - mean('mouthSmileLeft', 'mouthSmileRight') - mean('mouthStretchLeft', 'mouthStretchRight')) * gain, -1, 1),
    browY: clamp((d('browInnerUp') + mean('browOuterUpLeft', 'browOuterUpRight') - mean('browDownLeft', 'browDownRight')) * gain, -1, 1),
    eyeSmile: smile,
    eyeSmileL: smile,
  };
}

export function smoothParameters(
  current: Record<string, number>,
  target: Record<string, number>,
  dt: number,
  smoothing: number
): Record<string, number> {
  const tau = clamp(smoothing) * 0.25;
  const alpha = tau === 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / tau);
  return Object.fromEntries(
    Object.entries(target).map(([key, value]) => [key, (current[key] ?? value) + (value - (current[key] ?? value)) * alpha])
  );
}

export class FacePose {
  private body = new BodyPose();
  private arms = new ArmPose();
  private bodyEnabled = false;
  private face: RawFace | null = null;
  private neutral: RawFace | null = null;
  private seen = -Infinity;
  private params: Record<string, number> = { ...faceNeutral };
  private weight = 0;

  update(result: FaceResult, now: number) {
    if (result.body !== undefined) {
      this.body.update(result.body, now);
      this.arms.update(result.body, now);
    }
    const face = readFace(result);
    if (face) {
      this.face = face;
      this.seen = now;
    }
  }

  calibrate(now: number): boolean {
    const bodyOk = this.bodyEnabled && this.body.calibrate(now);
    const armsOk = this.bodyEnabled && this.arms.calibrate(now);
    if (!this.face || now - this.seen > 500) return bodyOk || armsOk;
    this.neutral = structuredClone(this.face);
    this.params = { ...faceNeutral };
    return true;
  }

  reset() {
    this.body.reset();
    this.arms.reset();
    this.face = null;
    this.neutral = null;
    this.seen = -Infinity;
    this.params = { ...faceNeutral };
    this.weight = 0;
  }

  sample(now: number, dt: number, options: TrackingOptions) {
    this.bodyEnabled = Boolean(options.bodyTracking);
    const body = this.body.sample(now, dt, options, this.arms.activity(now));
    const arms = this.arms.sample(now, dt, options);
    const tracking = Boolean(this.face) && now - this.seen <= 500;
    const target = tracking ? mapFace(this.face!, this.neutral, options) : faceNeutral;
    this.params = smoothParameters(this.params, target, dt, tracking ? options.smoothing : 0.7);
    if (tracking) {
      for (const eye of ['eyeLOpen', 'eyeROpen']) {
        if (target[eye] === 0) this.params[eye] = 0;
      }
    }
    this.weight = tracking || body.active || arms.active ? 1 : this.weight * Math.exp(-dt / 0.2);
    if (this.weight < 0.005) this.weight = 0;

    const params: Record<string, number> = { ...this.params };
    if (body.weight > 0) {
      for (const key of ['bodyAngleX', 'bodyAngleZ'] as const) {
        params[key] += (body.params[key] - params[key]) * body.weight;
      }
    }
    if (body.hipWeight > 0) {
      params.weightShift = body.params.weightShift;
    }
    Object.assign(params, arms.params);
    const weight = body.active || arms.active ? 1 : this.weight;
    const armWeights = Object.fromEntries(
      Object.entries(arms.weights).map(([key, value]) => [key, weight > 0 ? clamp(value / weight) : 0])
    );
    return {
      tracking: tracking || body.active || arms.active,
      params,
      weight,
      parameterWeights: {
        ...(body.hipWeight > 0 ? { weightShift: weight > 0 ? clamp(body.hipWeight / weight) : 0 } : {}),
        ...armWeights,
      } as Record<string, number>,
    };
  }
}

export function rmsLevel(samples: Float32Array, gain: number): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return clamp((Math.sqrt(sum / samples.length) - 0.008) * clamp(gain, 0, 10) * 5);
}
