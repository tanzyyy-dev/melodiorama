import { Vector3 } from 'three';
import { midiToFrequency } from '../../core/timeline/types';

/**
 * Candle Pyramid の寸法 (物理的な装置)。音高 → 寸法・位置の純粋な関数だけを置く。
 *
 * 座標: 台座の下面 (テーブルの上面) が y = 0、回転軸が原点を通る鉛直線。
 * 円盤は上から見て反時計回り (角度が増える向き) に回る。
 */

// ---------------------------------------------------------------- 台座とろうそく

export const BASE_R = 2.45;
export const BASE_TOP = 0.3;
export const CANDLE_COUNT = 8;
export const CANDLE_R = 2.15;
export const CANDLE_HEIGHT = 0.5;
export const CANDLE_RADIUS = 0.055;
/** 炎の中心の高さ */
export const FLAME_Y = BASE_TOP + 0.06 + CANDLE_HEIGHT + 0.07;

export function candleAngle(i: number): number {
  return (i * Math.PI * 2) / CANDLE_COUNT;
}

// ---------------------------------------------------------------- 回転部分

/** 円盤 (最下段の回り舞台を兼ねる真鍮の円盤オルゴール) */
export const DISC_R = 1.9;
export const DISC_Y = 0.55;
export const DISC_THICK = 0.025;
/** ピン (円盤の上面に立つ突起) */
export const PIN_H = 0.035;
export const PIN_R = 0.009;
export const PIN_TOP = DISC_Y + PIN_H;
/** 上の段 */
export const TIER1_Y = 1.45;
export const TIER1_R = 1.35;
export const TIER2_Y = 2.3;
export const TIER2_R = 0.9;
/** 羽根車 (ろうそくの上昇気流を受ける) */
export const WHEEL_Y = 3.3;
export const WHEEL_R = 2.3;
export const SHAFT_R = 0.05;
export const TOP_Y = 3.75;

// ---------------------------------------------------------------- 櫛歯

/** 櫛の背 (歯の根元が並ぶ棒) の方位。ろうそくとろうそくの間、正面のやや右 */
export const COMB_ANGLE = Math.PI / 2 - Math.PI / 8;
export const COMB_R_IN = 0.5;
export const COMB_R_OUT = 1.78;
/** 歯の根元の高さと、先端の高さ (先端だけがピンの頭より下がって、ピンに掛かる) */
export const TOOTH_ROOT_Y = PIN_TOP + 0.05;
export const ENGAGE = 0.006;
export const TOOTH_TIP_Y = PIN_TOP - ENGAGE;
export const TOOTH_WIDTH = 0.022;
export const TOOTH_THICK = 0.006;
/** 演奏しないときに櫛を持ち上げる量 (先端がピンに掛からなくなる) */
export const COMB_LIFT = 0.03;

/**
 * 片持ち梁 (根元を固定した棒) の振動数は 長さ² に反比例する: f ∝ t / L²。
 * 同じ厚さの歯なら L = L_REF · √(f_REF / f)。最高音の歯を L_REF にする。
 */
export const L_REF = 0.11;
export const F_REF = midiToFrequency(78); // F#5 (曲の最高音)

export function toothLength(midi: number): number {
  return L_REF * Math.sqrt(F_REF / midiToFrequency(midi));
}

/** 歯の根元の点 (櫛の背の上、半径 r) */
export function toothRoot(r: number, out = new Vector3()): Vector3 {
  return out.set(Math.cos(COMB_ANGLE) * r, TOOTH_ROOT_Y, Math.sin(COMB_ANGLE) * r);
}

/**
 * 歯は根元から、円盤の回転とは逆向き (ピンがやって来る側) へ水平に伸びる。
 * 先端は根元より外側の半径 √(r² + L²) にあり、そこを通るピンだけが先端に掛かる。
 */
export function toothTip(r: number, length: number, out = new Vector3()): Vector3 {
  const s = Math.sin(COMB_ANGLE);
  const c = Math.cos(COMB_ANGLE);
  return out.set(c * r + s * length, TOOTH_TIP_Y, s * r - c * length);
}

export function tipRadius(r: number, length: number): number {
  return Math.hypot(r, length);
}

export function tipAngle(r: number, length: number): number {
  const p = toothTip(r, length);
  return Math.atan2(p.z, p.x);
}

// ---------------------------------------------------------------- 止め車 (演奏の開始と終了)

/** 止め車の軸の位置 (櫛の支柱の横) */
export const STOP_ANGLE = COMB_ANGLE + 0.2;
export const STOP_WHEEL_R = 0.08;
export const STOP_WHEEL_SLOTS = 8;
