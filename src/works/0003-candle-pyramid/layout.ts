import { Vector3 } from 'three';
import { midiToFrequency } from '../../core/timeline/types';

/**
 * Candle Pyramid の寸法 (物理的な装置)。音高 → 寸法・位置の純粋な関数だけを置く。
 *
 * 座標: 台座の下面 (テーブルの上面) が y = 0、回転軸が原点を通る鉛直線。
 * 円盤は上から見て反時計回り (角度が増える向き) に回る。
 */

// ---------------------------------------------------------------- 台座とろうそく

/** 台座 (スノードームの丸い台。胡桃材を挽いたもの) */
export const BASE_R = 2.66;
export const BASE_TOP = 0.3;
export const CANDLE_COUNT = 8;
export const CANDLE_R = 2.15;
export const CANDLE_HEIGHT = 0.5;
export const CANDLE_RADIUS = 0.055;
/** 芯 (ろうそくの上面から 0.035 出ている) */
export const WICK_LENGTH = 0.035;
export const WICK_TOP = BASE_TOP + 0.06 + CANDLE_HEIGHT + WICK_LENGTH;
/** 炎の根元 (芯の先を包む位置) と、炎の中心の高さ */
export const FLAME_ROOT_Y = WICK_TOP - 0.022;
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
/** 羽根の幅と傾き */
export const BLADE_WIDTH = 0.2;
export const BLADE_TILT = 0.75;
/** 主軸 (羽根車と円盤をつなぐ鋼の軸) */
export const SHAFT_R = 0.03;
export const TOP_Y = 3.75;
/** 上の段の人形のいちばん高い所 (木の上の星)。段の板の上面から */
export const FIGURE_TOP = 0.54;

// ---------------------------------------------------------------- 固定の枠 (柱と梁)

/**
 * 台座から立つ 4 本の柱と、2 段の十字の梁。回る部分には触れず、歯車の軸受けを支える。
 * 柱は円盤とろうそくのあいだ、ろうそくとろうそくの間に立つ。
 */
export const FRAME_R = 2.1;
export const FRAME_POST_R = 0.035;
export const FRAME_ANGLES: readonly number[] = [0, 1, 2, 3].map((k) => Math.PI / 8 + (k * Math.PI) / 2);
export const BEAM_H = 0.05;
/** 中段の梁 (下段の人形の上、上段の板の下) と、上の梁 (上段の人形の上、羽根車の下) の中心の高さ */
export const MID_BEAM_Y = 2.11;
export const TOP_BEAM_Y = 3.0;
/** 梁の中央の下に吊った真鍮の地板 (歯車の軸を支える)。半径と厚さ */
export const GEAR_PLATE_R = 0.34;
export const GEAR_PLATE_THICK = 0.012;

// ---------------------------------------------------------------- 歯車 (段を回す)

/**
 * 歯車のモジュール: ピッチ円の半径 = GEAR_MODULE × 歯数 / 2。
 * 噛み合う 2 つの歯車は、軸間距離 = ピッチ円半径の和。
 */
export const GEAR_MODULE = 0.01;
export const GEAR_THICK = 0.03;
export function pitchRadius(teeth: number): number {
  return (GEAR_MODULE * teeth) / 2;
}

/** 下段を載せた筒 (中央の柱) と、上段を載せた筒。どちらも主軸のまわりを自由に回る */
export const SLEEVE_A_R = 0.07;
export const SLEEVE_A_BOTTOM = DISC_Y + 0.11;
export const SLEEVE_B_R = 0.045;

export type GearBody = 'shaft' | 'sleeveA' | 'sleeveB' | 'idlerA' | 'idlerC' | 'idlerD';
export interface GearSpec {
  readonly name: string;
  readonly teeth: number;
  /** 歯車の厚みの中心の高さ */
  readonly y: number;
  /** 載っている軸 */
  readonly body: GearBody;
}

/** 中段の歯車箱 (下段 = 中央の柱を回す): 主軸 → 2 段歯車 → 柱。同じ向きに 3 倍速 */
export const MID_LEVEL_A = MID_BEAM_Y - BEAM_H / 2 - GEAR_PLATE_THICK - 0.005 - GEAR_THICK / 2;
export const MID_LEVEL_B = MID_LEVEL_A - GEAR_THICK - 0.01;
/** 上の歯車箱 (上段を回す): 主軸 → 2 段歯車 → 2 段歯車 → 上段の筒。逆向きに 3.6 倍速 */
export const TOP_LEVEL_U = TOP_BEAM_Y - BEAM_H / 2 - GEAR_PLATE_THICK - 0.005 - GEAR_THICK / 2;
export const TOP_LEVEL_M = TOP_LEVEL_U - GEAR_THICK - 0.01;
export const TOP_LEVEL_L = TOP_LEVEL_M - GEAR_THICK - 0.01;

export const GEARS = {
  p1: { name: 'p1', teeth: 30, y: MID_LEVEL_A, body: 'shaft' },
  a1: { name: 'a1', teeth: 10, y: MID_LEVEL_A, body: 'idlerA' },
  a2: { name: 'a2', teeth: 20, y: MID_LEVEL_B, body: 'idlerA' },
  s1: { name: 's1', teeth: 20, y: MID_LEVEL_B, body: 'sleeveA' },
  p2: { name: 'p2', teeth: 24, y: TOP_LEVEL_U, body: 'shaft' },
  c1: { name: 'c1', teeth: 10, y: TOP_LEVEL_U, body: 'idlerC' },
  c2: { name: 'c2', teeth: 14, y: TOP_LEVEL_M, body: 'idlerC' },
  d1: { name: 'd1', teeth: 14, y: TOP_LEVEL_M, body: 'idlerD' },
  d2: { name: 'd2', teeth: 18, y: TOP_LEVEL_L, body: 'idlerD' },
  s2: { name: 's2', teeth: 12, y: TOP_LEVEL_L, body: 'sleeveB' },
} as const satisfies Record<string, GearSpec>;

/** 噛み合う組 */
export const MESHES: readonly (readonly [keyof typeof GEARS, keyof typeof GEARS])[] = [
  ['p1', 'a1'],
  ['a2', 's1'],
  ['p2', 'c1'],
  ['c2', 'd1'],
  ['d2', 's2'],
];

/** 中間歯車の軸の位置 (x, z)。中段は向かい合う 2 本、上段は 2 本の軸を三角形に置く */
const dA = pitchRadius(GEARS.p1.teeth) + pitchRadius(GEARS.a1.teeth);
const dC = pitchRadius(GEARS.p2.teeth) + pitchRadius(GEARS.c1.teeth);
const dD = pitchRadius(GEARS.d2.teeth) + pitchRadius(GEARS.s2.teeth);
const dCD = pitchRadius(GEARS.c2.teeth) + pitchRadius(GEARS.d1.teeth);
const gammaCD = Math.acos((dC * dC + dD * dD - dCD * dCD) / (2 * dC * dD));
const AXLE_C_ANGLE = FRAME_ANGLES[1];
export const IDLER_AXLES: Record<'idlerA' | 'idlerA2' | 'idlerC' | 'idlerD', { x: number; z: number }> = {
  idlerA: { x: Math.cos(FRAME_ANGLES[0]) * dA, z: Math.sin(FRAME_ANGLES[0]) * dA },
  idlerA2: { x: Math.cos(FRAME_ANGLES[2]) * dA, z: Math.sin(FRAME_ANGLES[2]) * dA },
  idlerC: { x: Math.cos(AXLE_C_ANGLE) * dC, z: Math.sin(AXLE_C_ANGLE) * dC },
  idlerD: { x: Math.cos(AXLE_C_ANGLE - gammaCD) * dD, z: Math.sin(AXLE_C_ANGLE - gammaCD) * dD },
};

/** 段の回転の速さ (主軸に対する倍率。負は逆回り) — 歯数の比から */
export const TIER1_RATIO = (GEARS.p1.teeth / GEARS.a1.teeth) * (GEARS.a2.teeth / GEARS.s1.teeth);
export const TIER2_RATIO = -(GEARS.p2.teeth / GEARS.c1.teeth) * (GEARS.c2.teeth / GEARS.d1.teeth) * (GEARS.d2.teeth / GEARS.s2.teeth);

/** 上段の筒の上端 (歯車 s2 の上面) と、下段の柱の上端 (歯車 s1 の上面) */
export const SLEEVE_A_TOP = MID_LEVEL_B + GEAR_THICK / 2;
export const SLEEVE_B_TOP = TOP_LEVEL_L + GEAR_THICK / 2;

// ---------------------------------------------------------------- スノードーム

/**
 * 二重のガラス球。内側の球の中は空気 (ろうそくが燃える)、2 枚のガラスのあいだは液体で満たされ、
 * 白い雪片 (薄い雲母の片) が沈んでいる。頂上には熱い空気の抜ける煙突、台座の縁には空気の取り入れ口。
 */
export const GLOBE_Y = 1.95;
export const GLOBE_RI = 2.84;
export const GLOBE_RO = 2.96;
/** 雪片が通る、2 枚のガラスのあいだの中ほどの半径 */
export const GLOBE_RM = (GLOBE_RI + GLOBE_RO) / 2;
/** ガラスを受ける真鍮の輪の上面 (ガラスの下端) */
export const COLLAR_TOP = BASE_TOP + 0.08;
/** 頂上の煙突の穴の半径 */
export const VENT_R = 0.16;

/** 高さ y における、球面 (半径 R) の水平半径 */
export function globeRadiusAt(R: number, y: number): number {
  const dy = y - GLOBE_Y;
  return Math.sqrt(Math.max(0, R * R - dy * dy));
}

/** 雪片の通り道の仰角 (球の中心から見た角度。0 = 赤道) */
export const SNOW_E_BOTTOM = Math.asin((COLLAR_TOP + 0.02 - GLOBE_Y) / GLOBE_RM);
export const SNOW_E_TOP = 0.95;
/** 揚げ管 (ポンプの噴流で雪片を吹き上げるガラス管) の方位: 4 本の柱の真後ろ */
export const JET_ANGLES = FRAME_ANGLES;
export const JET_TUBE_R = 0.02;

// ---------------------------------------------------------------- ポンプ (円盤の縁の歯車で回る)

/** 円盤の縁の歯車 (ピッチ円 = 円盤の半径) と、それに噛むポンプの小歯車 */
export const RIM_TEETH = Math.round((2 * DISC_R) / GEAR_MODULE);
export const PUMP_TEETH = 12;
export const PUMP_ANGLE = (7 * Math.PI) / 8;
export const RIM_GEAR_Y = DISC_Y - DISC_THICK - 0.03;
export const PUMP_R = DISC_R + pitchRadius(PUMP_TEETH);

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
