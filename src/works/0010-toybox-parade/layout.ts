import { midiToFrequency } from '../../core/timeline/types';
import { GLOCK_PITCHES, METAL_PITCHES } from './score';

/**
 * 寸法はすべてメートル相当。箱は卓上 (y = 0) に置き、正面が +z。
 * 楽団の床 (デッキ) は箱の中を上下する。ここでの y はデッキが上がりきったときの値。
 */
export const BOX_W = 2.36;
export const BOX_D = 1.52;
export const BOX_H = 0.74;
export const WALL = 0.05;
/** 正面の仕切り。これより前が胴 (ドラム) の区画、後ろが楽団の昇降する区画 */
export const PARTITION_Z = 0.49;
export const DECK_Y = BOX_H + 0.012;
export const LIFT_TRAVEL = 0.69;
/** 床の広さ (x は ±DECK_HALF_W、z は DECK_BACK..DECK_FRONT) */
export const DECK_HALF_W = 1.06;
export const DECK_BACK = -0.7;
export const DECK_FRONT = 0.46;
export const DECK_THICK = 0.04;
/** 昇降の歯竿 (床の後ろの角に立つ柱) と、箱に固定した小歯車 */
export const POST_X = 1.0;
export const POST_Z = -0.64;
export const RACK_BELOW = 0.045;
export const RACK_ABOVE = 0.665;
export const PINION_Y = 0.715;
export const PINION_R = 0.02;
export const RISER_H = 0.14;
export const RISER_FRONT = -0.08;

/** 両端自由の一様な棒: f = (4.730² / 2π L²)·√(E I / ρ A)、I/A = t²/12 */
export const STEEL = { E: 200e9, rho: 7850 };
export const ALUMINIUM = { E: 69e9, rho: 2700 };
const BEAM = 4.730 ** 2 / (2 * Math.PI);

export function barFrequency(length: number, thickness: number, material: { E: number; rho: number }): number {
  return BEAM / length ** 2 * Math.sqrt(material.E * thickness ** 2 / (12 * material.rho));
}

/** 指定の周波数になる長さ (厚さと材料は楽器ごとに一定) */
export function barLength(f: number, thickness: number, material: { E: number; rho: number }): number {
  return Math.sqrt(BEAM / f * Math.sqrt(material.E * thickness ** 2 / (12 * material.rho)));
}

export interface Instrument {
  readonly name: 'glock' | 'metal';
  readonly pitches: readonly number[];
  readonly thickness: number;
  readonly width: number;
  readonly material: { E: number; rho: number };
  readonly spacing: number;
  /** 打点 (音板中央) の z とデッキからの上面の高さ */
  readonly z: number;
  readonly top: number;
  readonly headRadius: number;
  /** 兵隊の立つ z・床の高さ・大きさ */
  readonly soldierZ: number;
  readonly floor: number;
  readonly scale: number;
}

// 鉄琴 (グロッケン): 鋼の板。厚さ 3.6 mm で C4 が約 0.27 m。
export const GLOCK: Instrument = {
  name: 'glock', pitches: GLOCK_PITCHES, thickness: 0.0036, width: 0.064, material: STEEL,
  spacing: 0.15, z: 0.33, top: 0.072, headRadius: 0.021, soldierZ: 0.07, floor: 0, scale: 1,
};
// 後列のメタロフォン: アルミの板。厚さ 5 mm で F2 が約 0.55 m。
export const METAL: Instrument = {
  name: 'metal', pitches: METAL_PITCHES, thickness: 0.005, width: 0.086, material: ALUMINIUM,
  spacing: 0.14, z: -0.28, top: RISER_H + 0.07, headRadius: 0.028, soldierZ: -0.62, floor: RISER_H, scale: 1.06,
};

export const SOLDIER = {
  /** 肩 (腕の回転軸) の床からの高さ・体の中心からの横のずれ (scale = 1) */
  shoulderY: 0.285,
  shoulderX: 0.052,
  shoulderZ: 0.012,
  height: 0.46,
  bodyRadius: 0.046,
};

export interface Bar {
  readonly instrument: Instrument;
  readonly index: number;
  readonly midi: number;
  readonly frequency: number;
  readonly length: number;
  readonly x: number;
  /** 腕の回転軸 (肩) */
  readonly pivot: { readonly x: number; readonly y: number; readonly z: number };
  /** 打った瞬間の玉の中心 */
  readonly contact: { readonly x: number; readonly y: number; readonly z: number };
  readonly reach: number;
  /** 接触時の腕の向き (z-y 平面で z 軸からの角度) */
  readonly restAngle: number;
  /** 胴 (ドラム) 上の溝の番号 */
  readonly lane: number;
}

function barsOf(inst: Instrument, laneOffset: number): Bar[] {
  const n = inst.pitches.length;
  return inst.pitches.map((midi, index) => {
    const frequency = midiToFrequency(midi);
    const x = (index - (n - 1) / 2) * inst.spacing;
    const s = inst.scale;
    const pivot = {
      x, y: inst.floor + SOLDIER.shoulderY * s, z: inst.soldierZ + SOLDIER.shoulderZ * s,
    };
    const contact = { x, y: inst.top + inst.thickness / 2 + inst.headRadius, z: inst.z };
    return {
      instrument: inst, index, midi, frequency,
      length: barLength(frequency, inst.thickness, inst.material),
      x, pivot, contact,
      reach: Math.hypot(contact.y - pivot.y, contact.z - pivot.z),
      restAngle: Math.atan2(contact.y - pivot.y, contact.z - pivot.z),
      lane: laneOffset + index,
    };
  });
}

export const BARS: readonly Bar[] = [...barsOf(METAL, 0), ...barsOf(GLOCK, METAL_PITCHES.length)];
export const LANES = BARS.length;

export function barFor(voice: number, midi: number): Bar {
  const name = voice === 0 ? 'glock' : 'metal';
  const bar = BARS.find((b) => b.instrument.name === name && b.midi === midi);
  if (!bar) throw new Error(`No ${name} bar for ${midi}`);
  return bar;
}

/** 玉の中心の位置 (デッキ上の座標)。phi は接触位置から上へ振り上げた角度 */
export function malletHead(bar: Bar, phi: number) {
  const a = bar.restAngle + phi;
  return { x: bar.x, y: bar.pivot.y + bar.reach * Math.sin(a), z: bar.pivot.z + bar.reach * Math.cos(a) };
}

/** 音板の支え (両端自由の振動の節: 端から 0.224 L) */
export const NODE = 0.224;

/** 正面の窓から見える、ピンを植えた胴 */
export const DRUM = {
  x0: -0.7,
  laneStep: 0.0875,
  y: 0.3,
  z: 0.598,
  radius: 0.085,
  /** 曲全体 (前後のゆとりを含む) で回る割合。1 未満なので同じピンが二度来ない */
  turns: 0.9,
  /** ピンの最大の高さ */
  pinHeight: 0.022,
};

export function laneX(lane: number): number {
  return DRUM.x0 + lane * DRUM.laneStep;
}
