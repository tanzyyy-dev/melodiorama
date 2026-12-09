/**
 * 螺旋のカリヨン (Spiral Carillon) の寸法と物理定数。
 *
 * 物理的な装置として、次の法則を守る (docs/DESIGN_GUIDELINES.md §4)。
 * ・音高はバーの長さだけで決まる。断面が一定の棒の曲げ振動では f ∝ 1/L² なので、
 *   半音上がるごとに長さは 2^(-1/24) 倍になる。
 * ・バーは振動の節 (両端から 0.224L) を 2 本の螺旋レールで支える (実物の鉄琴と同じ)。
 * ・1 音につき 1 個の鉄球が、バーの真上の管から自由落下して外端を打つ。
 *   球が自力で上昇することはない。持ち上げるのは中央のリフトだけ。
 * ・46 本のバーは 1 周 (7.5° 刻み) に並ぶので、各バーの真上・真下には他のバーがなく、
 *   落下経路が他の部品と交わらない。
 */
import type { Vec3 } from '../../core/motion/ballistic';

export type { Vec3 };

export const LOW_MIDI = 36; // C2
export const HIGH_MIDI = 81; // A5
/** 1 周を 48 等分し、46 本を並べる (最高音と最低音の間に 2 区画ぶんの隙間) */
export const STEP_ANGLE = (Math.PI * 2) / 48;
export const ANGLE0 = Math.PI * 0.5;
export const BASE_Y = 0.78;
export const STEP_Y = 0.085;
/** バー外端 (打点側) の半径。すべてのバーの外端はこの円筒上にそろう */
export const BAR_END_R = 1.25;
/** 最低音 (C2) のバーの長さ */
export const BAR_L0 = 0.9;
export const BAR_THICKNESS = 0.04;
export const BAR_WIDTH = 0.085;
/** 振動の節の位置 (両端からの比率)。自由-自由の棒の 1 次モード */
export const NODE_RATIO = 0.224;

/** 見た目の重力加速度 (単位/秒²) */
export const GRAVITY = 30;
/** 管の出口から打点までの落下距離 */
export const DROP = 0.5;
/** 鉄球がバーの角に当たる位置のずれ (球の半径に対する比) */
export const EDGE_OFFSET = 0.3;
/** 鉄球とバーの反発係数 (エネルギーの多くはバーの振動=音になる) */
export const RESTITUTION_BAR = 0.25;
/** ガラスケース */
export const CASING_R = 1.52;
export const RESTITUTION_GLASS = 0.3;
/** 台座の上の樋 */
export const PLINTH_TOP = 0.32;
export const GUTTER_Y = PLINTH_TOP + 0.01;
/** 樋の内縁の半径 (ケースで跳ね返って内へ戻る球も受け止める幅) */
export const GUTTER_INNER_R = 1.15;

export function register(midi: number): number {
  return Math.min(1, Math.max(0, (midi - LOW_MIDI) / (HIGH_MIDI - LOW_MIDI)));
}

export function barAngle(midi: number): number {
  return ANGLE0 + (midi - LOW_MIDI) * STEP_ANGLE;
}

export function barY(midi: number): number {
  return BASE_Y + (midi - LOW_MIDI) * STEP_Y;
}

export function barTopY(midi: number): number {
  return barY(midi) + BAR_THICKNESS / 2;
}

/** 長さ: f ∝ 1/L² より、L = L0 · 2^(-(m - m0)/24) */
export function barLength(midi: number): number {
  return BAR_L0 * Math.pow(2, -(midi - LOW_MIDI) / 24);
}

/** バー内端 (中心側) の半径 */
export function barInnerR(midi: number): number {
  return BAR_END_R - barLength(midi);
}

/** バー中央の半径 (振動の腹) */
export function barCenterR(midi: number): number {
  return BAR_END_R - barLength(midi) / 2;
}

/** 内側・外側の節の半径 (支持レールの位置) */
export function nodeRadii(midi: number): [number, number] {
  const L = barLength(midi);
  return [BAR_END_R - L * (1 - NODE_RATIO), BAR_END_R - L * NODE_RATIO];
}

/** 鉄球の半径: 低い音ほど大きく重い球 (管も太い) */
export function ballRadius(midi: number): number {
  return 0.068 - 0.024 * register(midi);
}

/** 鉄球が落ちる鉛直線の半径 (バー外端の角に当たるよう、わずかに外側) */
export function dropLineR(midi: number): number {
  return BAR_END_R + ballRadius(midi) * EDGE_OFFSET;
}

function polar(angle: number, r: number, y: number): Vec3 {
  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r };
}

/** 打撃の瞬間の鉄球の中心 (バー外端の上角に接する) */
export function contactPoint(midi: number): Vec3 {
  const R = ballRadius(midi);
  const d = R * EDGE_OFFSET;
  return polar(barAngle(midi), dropLineR(midi), barTopY(midi) + Math.sqrt(R * R - d * d));
}

/** 管の出口で鉄球が待つ位置 */
export function gatePoint(midi: number): Vec3 {
  const c = contactPoint(midi);
  return { x: c.x, y: c.y + DROP, z: c.z };
}

/** 打点 (バー外端の上角)。火花や光の糸の端点 */
export function strikePoint(midi: number): Vec3 {
  return polar(barAngle(midi), BAR_END_R - 0.01, barTopY(midi));
}

/** 管の出口から打点までの落下時間 */
export const DROP_TIME = Math.sqrt((2 * DROP) / GRAVITY);

export const TOWER_TOP = barY(HIGH_MIDI);
export const TOWER_MID = (barY(LOW_MIDI) + barY(HIGH_MIDI)) / 2;
/** 管を吊る冠の輪の高さ */
export const CROWN_Y = gatePoint(HIGH_MIDI).y + 0.5;

/**
 * 音高ごとの色 (打たれたバーの光)。五度圏の順に色相を割り当てるため、
 * 協和する音どうしは近い色、オクターブは同じ色になる。
 */
export function pitchHue(midi: number): number {
  const pc = ((midi % 12) + 12) % 12;
  const fifths = (pc * 7) % 12;
  return (0.11 + fifths / 12) % 1;
}
