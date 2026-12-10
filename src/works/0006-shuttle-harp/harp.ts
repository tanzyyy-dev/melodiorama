import { midiToFrequency } from '../../core/timeline/types';

/**
 * 半音階ハープの寸法と弦の物理。
 *
 * 座標: x = 低音から高音へ (m)、y = 上、z = 手前。弦はすべて z = 0 の平面に鉛直に張る。
 * 弦の下端は斜めの共鳴板 (y = BOARD_Y0 + BOARD_SLOPE·x) に、上端はネックに留まる。
 *
 * 弦の音高は f = (1 / 2L)·√(T / μ) (L: 振動する長さ、T: 張力、μ: 線密度)。
 *  ・E4 より上はナイロン弦で、オクターブ上がるごとに長さが半分になる (L·f 一定 = 波の速さ一定、
 *    すなわちどの弦も同じ応力で張られる)
 *  ・E4 より下は長さの伸びを 1 オクターブあたり 1.35 倍に抑え、そのぶん弦を太く重くする。
 *    E3 より下はナイロンの芯に銅線を巻いた巻線弦にする (実物のハープやピアノの低音弦と同じ方法)
 */
export const LOWEST_MIDI = 33; // A1
export const HIGHEST_MIDI = 100; // E7
export const STRING_COUNT = HIGHEST_MIDI - LOWEST_MIDI + 1;
/** 弦の間隔 (m) */
export const STRING_PITCH = 0.018;
export const BOARD_Y0 = 0.3;
export const BOARD_SLOPE = 0.4;

/** 高音部の弦の、波の速さ 2·L·f (m/s) */
export const TREBLE_WAVE_SPEED = 396;
/** 長さを半分ずつにする区間の下端 (E4) */
export const SPLIT_MIDI = 64;
export const BASS_GROWTH_PER_OCTAVE = 1.35;
export const NYLON_DENSITY = 1140; // kg/m³
export const COPPER_DENSITY = 8900;

export function stringX(midi: number): number {
  return (midi - LOWEST_MIDI) * STRING_PITCH;
}

/** 共鳴板 (弦の下端) の高さ */
export function boardY(x: number): number {
  return BOARD_Y0 + BOARD_SLOPE * x;
}

export function stringLength(midi: number): number {
  const lSplit = TREBLE_WAVE_SPEED / (2 * midiToFrequency(SPLIT_MIDI));
  if (midi >= SPLIT_MIDI) return TREBLE_WAVE_SPEED / (2 * midiToFrequency(midi));
  return lSplit * Math.pow(BASS_GROWTH_PER_OCTAVE, (SPLIT_MIDI - midi) / 12);
}

/** 張力 (N): 低音 160 N から最高音 60 N へなだらかに下げる */
export function stringTension(midi: number): number {
  const u = (midi - LOWEST_MIDI) / (HIGHEST_MIDI - LOWEST_MIDI);
  return 160 - 100 * u;
}

/** 線密度 μ (kg/m): 音高・長さ・張力から逆算する */
export function linearDensity(midi: number): number {
  const v = 2 * stringLength(midi) * midiToFrequency(midi);
  return stringTension(midi) / (v * v);
}

/** 巻線のある弦 (E3 より下) か */
export const WOUND_BELOW = 52;
export const CORE_RADIUS = 0.00055;
export function isWound(midi: number): boolean {
  return midi < WOUND_BELOW;
}

/**
 * 弦の太さ (半径 m)。ナイロン弦は μ = ρπr² から。巻線の弦は、ナイロンの芯 (半径 0.55 mm) に
 * 足りない質量の分だけ銅線を巻いた外径 (銅の占積率 0.75)
 */
export function stringRadius(midi: number): number {
  const mu = linearDensity(midi);
  if (!isWound(midi)) return Math.sqrt(mu / (Math.PI * NYLON_DENSITY));
  const core = CORE_RADIUS;
  const coreMu = Math.PI * core * core * NYLON_DENSITY;
  const copperArea = Math.max(0, mu - coreMu) / (COPPER_DENSITY * 0.75);
  return Math.sqrt(core * core + copperArea / Math.PI);
}

/** 弦の芯 (ナイロン) にかかる応力 (Pa)。巻線の弦は芯だけが張力を受ける */
export function coreStress(midi: number): number {
  const r = isWound(midi) ? CORE_RADIUS : stringRadius(midi);
  return stringTension(midi) / (Math.PI * r * r);
}

/** 弦の振動を表す周波数 (Hz): f = (1 / 2L)·√(T / μ) */
export function stringFrequency(midi: number): number {
  return Math.sqrt(stringTension(midi) / linearDensity(midi)) / (2 * stringLength(midi));
}

/**
 * ピック台車のレール。共鳴板と平行に、弦の下端から弦に沿って DK だけ上を通る (手前 z = RAIL_Z)。
 * 弦の下端から d の位置をはじくには、弦がその先に CLEAR 以上続いていなければならないので、
 * 上のレールほど届く弦が少ない (高音の短い弦には届かない)
 */
export const SHUTTLE_COUNT = 8;
export const RAIL_OFFSETS: readonly number[] = Array.from({ length: SHUTTLE_COUNT }, (_, k) => 0.026 + 0.02 * k);
export const RAIL_CLEAR = 0.025;
export const RAIL_Z = 0.045;

/** レール k の台車がはじける最も高い弦 */
export function railReach(k: number): number {
  let m = LOWEST_MIDI;
  while (m + 1 <= HIGHEST_MIDI && stringLength(m + 1) > RAIL_OFFSETS[k] + RAIL_CLEAR) m++;
  return m;
}

/** レール k の上で x にある点 (弦の平面上の、はじく位置) の高さ */
export function railY(k: number, x: number): number {
  return boardY(x) + RAIL_OFFSETS[k];
}

/** 弦の平面に面した側の、レールの左端 (駆動プーリー) と右端 (遊び車) の x */
export const RAIL_LEFT_X = -0.05;
export function railRightX(k: number): number {
  return stringX(railReach(k)) + STRING_PITCH / 2 + 0.035;
}

/** ダンパー (フェルトの棒): 弦の下端から DAMPER_OFFSET の高さで、弦の平面の裏側から全部の弦に当たる */
export const DAMPER_OFFSET = 0.036;
