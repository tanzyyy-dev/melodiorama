/**
 * 螺旋のカリヨン (Spiral Carillon) の寸法。
 *
 * 調律されたバーを半音ごとに 30° ずつ回しながら積み上げた「音高の螺旋」。
 * 12 半音で 1 周するため、オクターブ違いの音は真上・真下にそろう。
 * バーは外周のレールから内側へ片持ちで伸び、中央は吹き抜けになっている。
 * ビー玉はこの吹き抜けを横切ってバーからバーへ跳ぶ。
 */
import type { Vec3 } from '../../core/motion/ballistic';

export type { Vec3 };

export const LOW_MIDI = 36; // C2
export const HIGH_MIDI = 81; // A5
export const STEP_ANGLE = (Math.PI * 2) / 12;
/** C の位置する角度 */
export const ANGLE0 = Math.PI * 0.5;
export const BASE_Y = 0.62;
export const STEP_Y = 0.085;
/** 外周レールの半径 */
export const RAIL_R = 1.22;
/** バー外端の半径 */
export const BAR_OUTER_R = 1.2;
export const BAR_THICKNESS = 0.045;
/** ビー玉の出口 (頂上のランタン) */
export const EMITTER: Vec3 = { x: 0, y: BASE_Y + (HIGH_MIDI - LOW_MIDI) * STEP_Y + 0.75, z: 0 };
/** ビー玉の受け皿 (底の中央) */
export const BOWL_Y = 0.36;
/** 見た目の重力加速度 (単位/秒²) */
export const GRAVITY = 30;

export function register(midi: number): number {
  return Math.min(1, Math.max(0, (midi - LOW_MIDI) / (HIGH_MIDI - LOW_MIDI)));
}

export function barAngle(midi: number): number {
  return ANGLE0 + (midi - LOW_MIDI) * STEP_ANGLE;
}

export function barY(midi: number): number {
  return BASE_Y + (midi - LOW_MIDI) * STEP_Y;
}

/** 低い音ほど長いバー (実際の鍵盤打楽器と同じ) */
export function barLength(midi: number): number {
  return 0.8 - 0.32 * register(midi);
}

export function barWidth(midi: number): number {
  return 0.17 - 0.05 * register(midi);
}

/** バー先端 (内側の自由端) の半径 */
export function barTipR(midi: number): number {
  return BAR_OUTER_R - barLength(midi);
}

/** ビー玉が当たる点の半径 (先端寄り) */
export function contactR(midi: number): number {
  return barTipR(midi) + barLength(midi) * 0.3;
}

/** 半径 radius のビー玉がバーに接するときの中心位置 */
export function contactPoint(midi: number, radius: number): Vec3 {
  const a = barAngle(midi);
  const r = contactR(midi);
  return { x: Math.cos(a) * r, y: barY(midi) + BAR_THICKNESS / 2 + radius, z: Math.sin(a) * r };
}

/** バー上面の打点 (火花などの演出位置) */
export function strikePoint(midi: number): Vec3 {
  return contactPoint(midi, 0);
}

/** 塔の高さ (最下段〜最上段) */
export const TOWER_TOP = barY(HIGH_MIDI);
export const TOWER_MID = (barY(LOW_MIDI) + barY(HIGH_MIDI)) / 2;

/**
 * 音高ごとの色。五度圏の順に色相を割り当てるため、
 * 協和する音どうしは近い色になり、オクターブは同じ色になる。
 */
export function pitchHue(midi: number): number {
  const pc = ((midi % 12) + 12) % 12;
  const fifths = (pc * 7) % 12;
  return (0.11 + fifths / 12) % 1;
}
