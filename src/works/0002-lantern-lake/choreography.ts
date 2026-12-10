import { Vector3 } from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';
import type { NoteEvent } from '../../core/timeline/types';
import {
  BACK,
  DROP_FALL,
  DROP_TOP,
  LanternLayout,
  MOON_POS,
  RING_R,
  SKY_R,
  bellPosition,
  dropSize,
  rippleWavelength,
} from './layout';
import { VOICE_BASS, VOICE_CHORD, VOICE_MELODY } from './score';

/**
 * 振り付け: 楽譜の発音時刻だけを入力に、幻想空間のすべての動きを音楽時刻 t の関数として決める。
 *
 *   バス   … 月の光の柱を光の雫が降り、発音時刻ちょうどに湖の中心に落ちて波紋を広げる
 *   和音   … 直前の雫の波紋が、和音の発音時刻ちょうどに灯籠の輪へ届き、その音高の灯籠が灯る
 *   旋律   … 光の精が星の鈴を巡り、発音時刻ちょうどに鈴に触れて鳴らす。軌跡が旋律線を描く
 *   余韻   … 響き終えた灯籠の光は空へ昇り、星になって残る (曲が進むほど夜空の星が増える)
 */

/** 再生開始時の音楽時刻 (月の光の柱が降りてくる前奏) */
export const START_TIME = -4.5;
/** 雫の波紋が灯籠に届くまでの最短時間 (これより近い雫は和音の原因にしない) */
export const MIN_RIPPLE_LEAD = 0.35;
/** 和音の原因にならない波紋の広がる速さ */
export const FREE_RIPPLE_SPEED = RING_R / 0.9;
/** 波紋が見えている時間 */
export const RIPPLE_LIFE = 5;
/** 灯籠の光が空の星になるまでの時間 */
export const MOTE_FLIGHT = 9;

export interface Drop {
  /** 湖面に落ちる時刻 (= バスの発音時刻) */
  readonly time: number;
  readonly midi: number;
  readonly size: number;
  readonly velocity: number;
}

export interface Ripple {
  readonly t0: number;
  readonly midi: number;
  /** 波頭が広がる速さ */
  readonly speed: number;
  readonly wavelength: number;
  readonly amp: number;
  /** この波紋が灯す和音の時刻 (なければ null) */
  readonly lights: number | null;
}

export interface Mote {
  readonly note: NoteEvent;
  /** 灯籠を離れる時刻 */
  readonly depart: number;
  readonly from: Vector3;
  /** 途中の制御点 (まず真上へ昇る) */
  readonly via: Vector3;
  readonly to: Vector3;
}

type SpiritSeg =
  | { kind: 'hidden'; t0: number; t1: number }
  | { kind: 'hover'; t0: number; t1: number; center: Vector3; phase: number }
  | { kind: 'bezier'; t0: number; t1: number; p: [Vector3, Vector3, Vector3, Vector3] };

export interface Choreography {
  readonly lanterns: LanternLayout;
  readonly melody: readonly NoteEvent[];
  readonly chords: readonly NoteEvent[];
  readonly bass: readonly NoteEvent[];
  readonly drops: readonly Drop[];
  readonly ripples: readonly Ripple[];
  readonly motes: readonly Mote[];
  /** 光の精が姿を見せている時間帯 */
  readonly spiritSpan: readonly [number, number];
  /** 時刻 t の光の精の位置 (隠れているときは月の中) */
  spirit(t: number, out?: Vector3): Vector3;
  /** 光の精の見え方 0..1 (月から出てくる・帰るときに変わる) */
  spiritPresence(t: number): number;
  /** 波紋による湖面の高さ */
  waterHeight(x: number, z: number, t: number): number;
  /** 時刻 t に見えている波紋 */
  activeRipples(t: number, out: Ripple[]): Ripple[];
}

const HOVER_R = 0.17;
const HOVER_W = 2.2;

function hoverAt(seg: Extract<SpiritSeg, { kind: 'hover' }>, t: number, out: Vector3): Vector3 {
  const age = t - seg.t0;
  const r = HOVER_R * smoothstep(0, 0.6, age);
  const a = seg.phase + HOVER_W * age;
  return out.set(
    seg.center.x + Math.cos(a) * r,
    seg.center.y + 0.05 * Math.sin(1.3 * age) * smoothstep(0, 0.8, age),
    seg.center.z + Math.sin(a) * r,
  );
}

function bezierAt(p: [Vector3, Vector3, Vector3, Vector3], u: number, out: Vector3): Vector3 {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const c = 3 * v * u * u;
  const d = u * u * u;
  return out.set(
    a * p[0].x + b * p[1].x + c * p[2].x + d * p[3].x,
    a * p[0].y + b * p[1].y + c * p[2].y + d * p[3].y,
    a * p[0].z + b * p[1].z + c * p[2].z + d * p[3].z,
  );
}

/** 2 つの時刻の音符が同じ和音か (分散のずれを含む) */
const sameOnset = (a: number, b: number) => Math.abs(a - b) < 0.1;

/** 月から見て手前の、光の精の出入り口 */
const MOON_GATE = MOON_POS.clone().multiplyScalar(0.92);

export function buildChoreography(notes: readonly NoteEvent[]): Choreography {
  const melody = notes.filter((n) => n.voice === VOICE_MELODY);
  const chords = notes.filter((n) => n.voice === VOICE_CHORD);
  const bass = notes.filter((n) => n.voice === VOICE_BASS);
  const lanterns = new LanternLayout(chords.map((n) => n.midi));
  const lastTime = notes[notes.length - 1].time;

  // ---- 光の雫と波紋 (同時に落ちる雫は 1 つの波紋になる)
  const drops: Drop[] = bass.map((n) => ({ time: n.time, midi: n.midi, size: dropSize(n.midi), velocity: n.velocity }));
  const groups: { t0: number; midi: number; amp: number }[] = [];
  for (const d of drops) {
    const g = groups[groups.length - 1];
    if (g && sameOnset(g.t0, d.time)) {
      g.midi = Math.min(g.midi, d.midi);
      g.amp = Math.max(g.amp, d.velocity);
    } else groups.push({ t0: d.time, midi: d.midi, amp: d.velocity });
  }
  // 和音の発音時刻 (分散の最初の音)
  const chordTimes: number[] = [];
  for (const n of chords) if (!chordTimes.length || !sameOnset(chordTimes[chordTimes.length - 1], n.time)) chordTimes.push(n.time);
  // 各和音を灯す波紋: 和音より MIN_RIPPLE_LEAD 以上前に落ちた、最も新しい雫
  const lightsOf = new Map<number, number>();
  for (const tc of chordTimes) {
    let src = -1;
    for (let i = 0; i < groups.length; i++) if (groups[i].t0 <= tc - MIN_RIPPLE_LEAD) src = i;
    if (src < 0) throw new Error(`No drop before the chord at ${tc.toFixed(2)}s`);
    if (lightsOf.has(src)) throw new Error(`Drop at ${groups[src].t0.toFixed(2)}s would light two chords`);
    lightsOf.set(src, tc);
  }
  const ripples: Ripple[] = groups.map((g, i) => {
    const tc = lightsOf.get(i) ?? null;
    return {
      t0: g.t0,
      midi: g.midi,
      speed: tc === null ? FREE_RIPPLE_SPEED : RING_R / (tc - g.t0),
      wavelength: rippleWavelength(g.midi),
      amp: 0.045 * (0.5 + g.amp),
      lights: tc,
    };
  });
  const rippleT0 = ripples.map((r) => r.t0);

  // ---- 灯籠の光が空へ昇って星になる
  const motes: Mote[] = chords.map((note) => {
    const rand = mulberry32(1888 + note.id * 7);
    const from = lanterns.position(note.midi).setY(0.22);
    let az = BACK + (rand() - 0.5) * 2.7;
    let el = 0.12 + Math.pow(rand(), 0.8) * 0.62;
    // 月の円盤には重ねない
    const moonEl = Math.atan2(MOON_POS.y, -MOON_POS.z);
    if (Math.abs(az - BACK) < 0.14 && Math.abs(el - moonEl) < 0.14) {
      az += az < BACK ? -0.16 : 0.16;
      el += 0.08;
    }
    const to = new Vector3(Math.cos(el) * Math.cos(az) * SKY_R, Math.sin(el) * SKY_R, Math.cos(el) * Math.sin(az) * SKY_R);
    const via = from.clone().setY(from.y + 5.5);
    // 最後の和音は響きが長いので、響きの途中で昇りはじめる
    const depart = Math.min(note.release, note.time + 4);
    return { note, depart, from, via, to };
  });

  // ---- 光の精の道筋
  const segs: SpiritSeg[] = [];
  const first = melody[0];
  const tAppear = first.time - 7.5;
  segs.push({ kind: 'hidden', t0: -Infinity, t1: tAppear });
  {
    // 月から降りてきて、最初の鈴に触れる
    const p3 = bellPosition(first.midi);
    const p0 = MOON_GATE.clone();
    segs.push({
      kind: 'bezier',
      t0: tAppear,
      t1: first.time,
      p: [p0, p0.clone().lerp(p3, 0.35).setY(p0.y * 0.3 + 4), p3.clone().setY(p3.y + 1.6), p3],
    });
  }
  const tmp = new Vector3();
  const tmp2 = new Vector3();
  for (let i = 0; i < melody.length; i++) {
    const n = melody[i];
    const center = bellPosition(n.midi);
    const phase = i * 2.39996; // 黄金角: 鈴ごとに回りはじめる向きを変える
    const next = melody[i + 1];
    if (!next) {
      // 最後の音: 終止和音の響きのあいだ鈴のそばにいて、月へ帰る
      const leave = lastTime + 1.2;
      const hover = { kind: 'hover' as const, t0: n.time, t1: leave, center, phase };
      segs.push(hover);
      const p0 = hoverAt(hover, leave, new Vector3());
      const p3 = MOON_GATE.clone();
      segs.push({ kind: 'bezier', t0: leave, t1: leave + 7, p: [p0, p0.clone().setY(p0.y + 2.5), p3.clone().lerp(p0, 0.4).setY(p3.y + 2), p3] });
      segs.push({ kind: 'hidden', t0: leave + 7, t1: Infinity });
      break;
    }
    const gap = next.time - n.time;
    const travel = clamp(gap * 0.6, 0.22, 1.1);
    const leave = next.time - travel;
    const hover = { kind: 'hover' as const, t0: n.time, t1: leave, center, phase };
    segs.push(hover);
    const p0 = hoverAt(hover, leave, new Vector3());
    // 離れるときの速度 (周回の接線方向) を引き継いで、次の鈴へ上から降りるように触れる
    const vel = hoverAt(hover, leave + 1e-3, tmp).sub(hoverAt(hover, leave - 1e-3, tmp2)).multiplyScalar(1 / 2e-3);
    const p3 = bellPosition(next.midi);
    const lift = 0.12 + 0.22 * p0.distanceTo(p3);
    const p1 = p0.clone().addScaledVector(vel, travel / 3);
    p1.y += lift;
    const p2 = p3.clone().setY(p3.y + lift * 0.8);
    segs.push({ kind: 'bezier', t0: leave, t1: next.time, p: [p0, p1, p2, p3] });
  }
  const segT0 = segs.map((s) => s.t0);
  const spiritSpan: [number, number] = [tAppear, (segs[segs.length - 1] as SpiritSeg).t0];

  const findSeg = (t: number): SpiritSeg => {
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segT0[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return segs[lo];
  };

  const spirit = (t: number, out = new Vector3()): Vector3 => {
    const s = findSeg(t);
    if (s.kind === 'hidden') return out.copy(MOON_GATE);
    if (s.kind === 'hover') return hoverAt(s, t, out);
    const u = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
    return bezierAt(s.p, u, out);
  };

  const spiritPresence = (t: number): number =>
    smoothstep(spiritSpan[0], spiritSpan[0] + 2.5, t) * (1 - smoothstep(spiritSpan[1] - 2.5, spiritSpan[1], t));

  const lastRippleBefore = (t: number): number => {
    let lo = 0;
    let hi = rippleT0.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rippleT0[mid] <= t) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  };

  const activeRipples = (t: number, out: Ripple[]): Ripple[] => {
    out.length = 0;
    for (let i = lastRippleBefore(t); i >= 0; i--) {
      const r = ripples[i];
      if (t - r.t0 > RIPPLE_LIFE) break;
      out.push(r);
    }
    return out;
  };

  const scratch: Ripple[] = [];
  const waterHeight = (x: number, z: number, t: number): number => {
    const dist = Math.hypot(x, z);
    let h = 0;
    for (const r of activeRipples(t, scratch)) h += rippleHeight(r, dist, t);
    return h;
  };

  return {
    lanterns,
    melody,
    chords,
    bass,
    drops,
    ripples,
    motes,
    spiritSpan,
    spirit,
    spiritPresence,
    waterHeight,
    activeRipples,
  };
}

/** 波頭の半径 */
export function rippleFront(r: Ripple, t: number): number {
  return r.speed * Math.max(0, t - r.t0);
}

/**
 * 波紋 1 つによる、中心から dist の湖面の高さ。
 * 波頭 (いちばん高い山) が rippleFront にあり、そこから内側へ波長 λ の波が続く。
 * シェーダ (scene/water.ts) と同じ式。
 */
export function rippleHeight(r: Ripple, dist: number, t: number): number {
  const age = t - r.t0;
  if (age <= 0 || age > RIPPLE_LIFE) return 0;
  const x = dist - rippleFront(r, t);
  const w = r.wavelength * 0.8;
  const env = Math.exp(-age / 2.4) * Math.exp(-rippleFront(r, t) / 4) * smoothstep(0, 0.08, age);
  // 中心近くは波が広がりきるまで高さを抑える
  return r.amp * env * Math.exp(-(x * x) / (w * w)) * Math.cos((2 * Math.PI * x) / r.wavelength);
}

/** 雫の位置: 落ちる時刻の DROP_FALL 秒前に柱の上に現れ、落ちながら速くなる */
export function dropHeight(drop: Drop, t: number): number | null {
  const u = (t - (drop.time - DROP_FALL)) / DROP_FALL;
  if (u < 0 || u > 1) return null;
  return DROP_TOP * (1 - u * u);
}

/** 灯籠の光が昇る道筋 (2 次ベジェ)。u は 0..1。シェーダ (scene/motes.ts) と同じ式 */
export function moteEase(s: number): number {
  const v = 1 - clamp(s, 0, 1);
  return 1 - v * v * v;
}

export function motePosition(m: Mote, t: number, out = new Vector3()): Vector3 | null {
  const s = (t - m.depart) / MOTE_FLIGHT;
  if (s < 0) return null;
  const u = moteEase(s);
  const a = (1 - u) * (1 - u);
  const b = 2 * u * (1 - u);
  const c = u * u;
  return out.set(
    a * m.from.x + b * m.via.x + c * m.to.x,
    a * m.from.y + b * m.via.y + c * m.to.y,
    a * m.from.z + b * m.via.z + c * m.to.z,
  );
}
