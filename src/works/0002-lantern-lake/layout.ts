import { Vector3 } from 'three';

/**
 * Lantern Lake の配置。音高 → 位置の純粋な関数だけを置く。
 *
 * 座標: 湖面が y = 0、湖の中心 (月の光の柱が落ちる所) が原点。
 * カメラは主に +z 側から -z 側 (月のある方角) を見る。
 *
 * この作品は「法則のない幻想空間」(DESIGN.md)。光は重さを持たず、音楽から生まれ、
 * 音楽が終わると空へ昇って星になる。
 */

/** 湖の中心から灯籠の輪までの半径 */
export const RING_R = 2.4;
/** 星の鈴の螺旋の半径 */
export const HELIX_R = 1.25;
/** 光の雫が現れる高さ (月の光の柱の中) */
export const DROP_TOP = 5.2;
/** 雫が湖面に届くまでの時間 */
export const DROP_FALL = 2.0;
/** 月の位置 (遠景) */
export const MOON_POS = new Vector3(0, 9.5, -46);
export const MOON_R = 2.6;
/** 灯籠の光が昇って星になる天球の半径 */
export const SKY_R = 34;

/** 方位角 a、半径 r の湖面上の点 (x, z) */
export function polar(a: number, r: number, y = 0, out = new Vector3()): Vector3 {
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** カメラ側 (+z) の方位角 */
export const FRONT = Math.PI / 2;
/** 月の側 (-z) の方位角 */
export const BACK = -Math.PI / 2;

// ---------------------------------------------------------------- 灯籠 (和音)

/**
 * 灯籠の並び。和音に使われる音高を低い順に、輪の奥 (月の側) から一周に等間隔で置く。
 * 輪の継ぎ目 (最低音と最高音の間) は月の真下にくる。
 */
export class LanternLayout {
  readonly midis: readonly number[];
  private readonly index = new Map<number, number>();

  constructor(chordMidis: Iterable<number>) {
    this.midis = [...new Set(chordMidis)].sort((a, b) => a - b);
    this.midis.forEach((m, i) => this.index.set(m, i));
  }

  get count(): number {
    return this.midis.length;
  }

  rank(midi: number): number {
    const i = this.index.get(midi);
    if (i === undefined) throw new Error(`No lantern for midi ${midi}`);
    return i;
  }

  angle(midi: number): number {
    return BACK + ((this.rank(midi) + 0.5) / this.count) * Math.PI * 2;
  }

  position(midi: number, out = new Vector3()): Vector3 {
    return polar(this.angle(midi), RING_R, 0, out);
  }

  /** 0 (最低音) .. 1 (最高音) */
  register(midi: number): number {
    return this.count > 1 ? this.rank(midi) / (this.count - 1) : 0.5;
  }

  /** 灯籠の大きさ (低い音ほど大きい) */
  size(midi: number): number {
    return 0.2 - 0.075 * this.register(midi);
  }
}

// ---------------------------------------------------------------- 星の鈴 (旋律)

/** 旋律の音域 */
export const MELODY_LOW = 64; // E4
export const MELODY_HIGH = 81; // A5
/** 半音あたりの螺旋の回転角と上昇量 */
export const HELIX_STEP_ANGLE = (Math.PI * 2) / 19;
export const HELIX_STEP_Y = 0.13;
export const HELIX_BASE_Y = 0.95;
/** 最低音 (E4) の鈴の方位角: カメラから見て左手前 */
export const HELIX_ANGLE0 = FRONT + 0.75;

export function bellAngle(midi: number): number {
  return HELIX_ANGLE0 + (midi - MELODY_LOW) * HELIX_STEP_ANGLE;
}

export function bellPosition(midi: number, out = new Vector3()): Vector3 {
  return polar(bellAngle(midi), HELIX_R, HELIX_BASE_Y + (midi - MELODY_LOW) * HELIX_STEP_Y, out);
}

/** 0 (E4) .. 1 (A5) */
export function melodyRegister(midi: number): number {
  return Math.min(1, Math.max(0, (midi - MELODY_LOW) / (MELODY_HIGH - MELODY_LOW)));
}

// ---------------------------------------------------------------- 光の雫 (バス)

export const BASS_LOW = 33; // A1
export const BASS_HIGH = 55; // G3

/** 0 (A1) .. 1 (G3) */
export function bassRegister(midi: number): number {
  return Math.min(1, Math.max(0, (midi - BASS_LOW) / (BASS_HIGH - BASS_LOW)));
}

/** 雫の大きさ (低い音ほど大きい) */
export function dropSize(midi: number): number {
  return 0.16 - 0.07 * bassRegister(midi);
}

/** 波紋の波長 (低い音ほど長く、ゆったりした波) */
export function rippleWavelength(midi: number): number {
  return 0.2 + 0.26 * (1 - bassRegister(midi));
}
