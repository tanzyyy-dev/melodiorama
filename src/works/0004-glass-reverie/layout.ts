import { midiToFrequency } from '../../core/timeline/types';

/**
 * グラスハープの配置と調律。
 *
 * 音高はグラスの寸法と水のかさだけで決まる (現実のグラスハープと同じ物理):
 *
 * ・空のグラス (殻) の振動数: f₀ = K · t / R²
 *     t = ガラスの厚さ、R = 縁の半径 (薄い殻の曲げ振動。Rayleigh)。大きいほど低い。
 * ・水を入れると、縁と一緒に動く水の質量のぶん低くなる:
 *     f = f₀ / √(1 + β (h/H)⁴)    (A. P. French, "In vino veritas", Am. J. Phys. 51, 1983)
 *     h = 水の深さ、H = グラスの深さ。水が多いほど低い。
 *
 * グラスは 6 半音ごとの「型」でそろえてある (同じ型のグラスは同じ大きさ・同じ空の音)。
 * 型の中では、水を多く入れたものほど低い音になる。型の空の音は、型のいちばん高い音の 1.5 半音上
 * (いちばん高い音のグラスにも少し水が入る) にしてある。
 *
 * 低音 (C3 以下の 3 つの型) は厚いクリスタルの鉢、それより上は脚付きのグラス。
 */

export const LOWEST_MIDI = 34; // Bb1
export const GROUP_SPAN = 6;
/** 型の空の音: 型のいちばん高い音 + この半音数 */
export const DRY_MARGIN = 1.5;
/** 殻の定数 K (縁の半径が 0.0861 の薄いグラスが 1397 Hz になる値) */
export const SHELL_K = 10.35;
export const GOBLET_WALL = 1;
export const BOWL_WALL = 2.5;
/** 水の効果の大きさ β (グラスの形と、ガラス・水の密度比で決まる定数) */
export const WATER_BETA = 1.8;
/** 型の番号がこれ以下なら鉢 */
export const LAST_BOWL_GROUP = 2;

/** 深さ / 縁の半径 */
export const GOBLET_DEPTH = 1.3;
export const BOWL_DEPTH = 0.62;
/** 脚付きグラスの脚の長さ (縁の半径に対する比) と台の厚さ */
export const GOBLET_STEM = 0.9;
export const GOBLET_FOOT = 0.06;
/** 鉢の底の厚さ (縁の半径に対する比) と、鉢を受けるフェルトの輪の高さ */
export const BOWL_BASE = 0.07;
export const FELT_H = 0.03;

/** 台: テーブルの天板 (y=0) と、中央の柱に付いた 2 段の棚板 */
export const TABLE_R = 2.95;
export const TIER_Y = [0, 0.42, 0.96] as const;
export const TIER_PLATE_T = 0.045;
/** 各段のグラスの輪の半径の下限 (下の段の鉢が上の棚板の下に入らないように) */
const RING_MIN_R = [2.2, 0, 0];
const RING_GAP = [0.2, 0.12, 0.1];
/** 中央の柱の頂上の水晶玉 (妖精の住みか) */
export const FINIAL_Y = 1.62;
export const FINIAL_R = 0.075;
export const COLUMN_R = 0.07;

export type GlassKind = 'bowl' | 'goblet';

export interface Glass {
  readonly index: number;
  readonly midi: number;
  /** 水を入れた状態の振動数 (= 平均律の音高) */
  readonly frequency: number;
  readonly group: number;
  readonly kind: GlassKind;
  /** 空のときの振動数 */
  readonly dryFrequency: number;
  /** ガラスの厚さ (相対値) */
  readonly wall: number;
  /** 縁の半径 */
  readonly radius: number;
  /** 深さ (内側の底から縁まで) */
  readonly depth: number;
  /** 水の深さ / 深さ */
  readonly fill: number;
  /** 0 = テーブル、1 = 中段、2 = 上段 */
  readonly ring: number;
  /** 配置の方位角 (x = r cos φ, z = r sin φ) */
  readonly angle: number;
  readonly x: number;
  readonly z: number;
  /** 内側の底の高さ */
  readonly bottomY: number;
  /** 縁の高さ */
  readonly rimY: number;
  /** 置いてある面の高さ */
  readonly standY: number;
}

export function groupOf(midi: number): number {
  return Math.floor((midi - LOWEST_MIDI) / GROUP_SPAN);
}

export function dryMidiOf(group: number): number {
  return LOWEST_MIDI + group * GROUP_SPAN + GROUP_SPAN - 1 + DRY_MARGIN;
}

/** 空のグラスの振動数 f₀ = K t / R² */
export function shellFrequency(wall: number, radius: number): number {
  return (SHELL_K * wall) / (radius * radius);
}

/** 水を入れたグラスの振動数 f = f₀ / √(1 + β x⁴) */
export function wetFrequency(dry: number, fill: number): number {
  return dry / Math.sqrt(1 + WATER_BETA * Math.pow(fill, 4));
}

/** f になる水のかさ (wetFrequency の逆関数) */
export function fillFor(dry: number, f: number): number {
  const q = (dry / f) ** 2 - 1;
  if (q < 0) throw new Error(`Cannot tune ${f} Hz above the dry glass (${dry} Hz)`);
  return Math.pow(q / WATER_BETA, 0.25);
}

/** 内側の形 (縁の半径を 1 としたときの、底からの高さ y での半径)。楕円の下半分 */
export function profileRadius(y: number, depth: number): number {
  const u = Math.min(1, Math.max(0, y / depth));
  return Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
}

export function ringOfGroup(group: number): number {
  return group <= LAST_BOWL_GROUP ? 0 : group <= 5 ? 1 : 2;
}

export interface Layout {
  readonly glasses: readonly Glass[];
  readonly ringRadius: readonly number[];
  /** MIDI → グラス */
  glassOf(midi: number): Glass;
}

/**
 * 曲で使う音高ごとに 1 つのグラスを作り、段ごとの輪に並べる。
 * 輪の上では、正面から見て左奥 → 左 → 手前 → 右 → 右奥の順に高くなる (鍵盤と同じ左から右)。
 * 段は内側・上ほど高い音なので、全体ではらせん階段のように音階が上っていく。
 */
export function buildLayout(midis: Iterable<number>): Layout {
  const sorted = [...new Set(midis)].sort((a, b) => a - b);
  const proto = sorted.map((midi) => {
    const group = groupOf(midi);
    const kind: GlassKind = group <= LAST_BOWL_GROUP ? 'bowl' : 'goblet';
    const wall = kind === 'bowl' ? BOWL_WALL : GOBLET_WALL;
    const dryFrequency = midiToFrequency(dryMidiOf(group));
    const radius = Math.sqrt((SHELL_K * wall) / dryFrequency);
    const frequency = midiToFrequency(midi);
    const fill = fillFor(dryFrequency, frequency);
    const depth = radius * (kind === 'bowl' ? BOWL_DEPTH : GOBLET_DEPTH);
    return { midi, group, kind, wall, dryFrequency, radius, frequency, fill, depth, ring: ringOfGroup(group) };
  });
  const ringRadius: number[] = [];
  const glasses: Glass[] = [];
  for (let ring = 0; ring < 3; ring++) {
    const members = proto.filter((p) => p.ring === ring);
    const span = members.reduce((s, p) => s + 2 * p.radius, 0);
    const r = Math.max(RING_MIN_R[ring], (span + members.length * RING_GAP[ring]) / (2 * Math.PI));
    ringRadius.push(r);
    // 隙間は均等に配る
    const gap = (2 * Math.PI * r - span) / members.length;
    let s = gap / 2;
    for (const p of members) {
      s += p.radius;
      // 奥 (φ = 3π/2) から、左 (φ = π)・手前 (π/2)・右 (0) へ
      const angle = (3 * Math.PI) / 2 - s / r;
      s += p.radius + gap;
      const standY = TIER_Y[ring] + (ring === 0 ? 0 : TIER_PLATE_T / 2);
      const bottomY = p.kind === 'bowl' ? standY + FELT_H + BOWL_BASE * p.radius : standY + (GOBLET_FOOT + GOBLET_STEM) * p.radius;
      glasses.push({
        ...p,
        index: glasses.length,
        angle,
        x: r * Math.cos(angle),
        z: r * Math.sin(angle),
        standY,
        bottomY,
        rimY: bottomY + p.depth,
      });
    }
  }
  const byMidi = new Map(glasses.map((g) => [g.midi, g]));
  return {
    glasses,
    ringRadius,
    glassOf(midi: number) {
      const g = byMidi.get(midi);
      if (!g) throw new Error(`No glass for ${midi}`);
      return g;
    },
  };
}

/** 棚板の半径 */
export function plateRadius(layout: Layout, ring: 1 | 2): number {
  const rs = layout.glasses.filter((g) => g.ring === ring);
  return layout.ringRadius[ring] + Math.max(...rs.map((g) => g.radius)) + 0.09;
}
