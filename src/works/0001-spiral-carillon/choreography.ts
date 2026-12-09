import { createIntegralTable, smoothstep } from '../../core/math';
import type { NoteEvent } from '../../core/timeline/types';
import {
  BALL_R,
  CASING_R,
  CHUTE_END,
  CHUTE_START,
  DROP_TIME,
  EDGE_OFFSET,
  ELBOW_SPEED,
  ESC_DELAY,
  KICK_SPEED,
  LEDGE_END,
  LEDGE_LEN,
  FLOOR_ACCEL,
  FLOOR_BALL_DY,
  FLOOR_DIR,
  FLOOR_SLOPE,
  GRAVITY,
  HIGH_MIDI,
  HOLE_R,
  LANE_ANGLE,
  LANE_R,
  LIFT_BOTTOM_Y,
  LIFT_PITCH,
  LIFT_RATE,
  LIFT_SPAN,
  LOW_MIDI,
  MAG_K,
  OVERFLOW_ANGLE,
  PLINTH_TOP,
  RESTITUTION_BAR,
  RESTITUTION_GLASS,
  RING_ACCEL,
  RING_DROP,
  RING_DS_DU,
  RING_STEPS,
  ROLL_FACTOR,
  SHIFT_TIME,
  STEP_ANGLE,
  TUBE_R,
  barAngle,
  contactPoint,
  floorY,
  gatePoint,
  polar,
  ringAngle,
  ringPoint,
  ringU,
  ringY,
  type Vec3,
} from './layout';

/**
 * 振り付け: 装置の中のすべての鉄球の一生を、音楽時刻の関数として事前に計算する。
 *
 * 鉄球は閉じた循環をする。
 *   1. 管の下部 (弾倉) で待ち、発音時刻の DROP_TIME 秒前に爪が開いて自由落下し、バーの角を打つ。
 *   2. 反射の法則で外へ跳ね、ガラスケースで跳ね返り、フェルト張りの漏斗に落ちて止まる。
 *   3. 漏斗の勾配を中心へ転がり (加速度 5/7·g·sinθ)、中央の溜めの穴に落ちる。
 *   4. リフトのコイルが 1 回転ごとに 1 個ずつすくい上げ、頂上まで運ぶ (唯一の上昇)。
 *   5. 頂上から樋を転がって分配の輪に入り、全管の口の上を順に転がる。
 *      弾倉に空きのある管の口では蓋が開き、球はその管に落ちて弾倉の一番上に載る。
 *      どの管にも入らなかった球は、輪の終点の溢れ管から漏斗へ戻る。
 *
 * 発音時刻 (楽譜) だけが固定された入力で、そこから時刻順の離散イベントとして
 * 各球の区間 (静止・放物運動・斜面の転がり・輪の転がり・リフト) を決める。
 * 区間はすべて解析的な式なので、描画では t から直接位置を求められる。
 */

/** 作品の開始時刻 (最初の音の前に、ゼンマイを巻く前奏がある) */
export const START_TIME = -4.2;
/** 計算の始点 (装置は静止している) */
export const T_BEGIN = START_TIME - 1;
/** 輪の上で、管の口の蓋が球の到着より前に開く時間 */
export const FLAP_LEAD = 0.08;
/** 溜めの穴に落ちてから、コイルの入口に転がり着くまで */
export const SUMP_TIME = 0.5;
/** 最初に溜めにある球の数 */
const SUMP_INITIAL = 40;

export type Seg =
  | { k: 'rest'; t0: number; t1: number; p: Vec3 }
  | { k: 'fall'; t0: number; t1: number; p: Vec3; v: Vec3 }
  | { k: 'line'; t0: number; t1: number; p: Vec3; d: Vec3; v: number; a: number }
  | { k: 'ring'; t0: number; t1: number; v: number; a: number }
  | { k: 'lift'; t0: number; t1: number; j: number }
  | { k: 'hidden'; t0: number; t1: number };

export interface Track {
  id: number;
  segs: Seg[];
}

export interface Strike {
  note: NoteEvent;
  track: Track;
  /** 爪が開く時刻 */
  release: number;
  impactIn: Vec3;
  impactOut: Vec3;
  /** 溜めの穴に消える時刻 */
  hideAt: number;
}

export interface Choreography {
  tracks: Track[];
  /** 発音時刻の順 */
  strikes: Strike[];
  /** 管ごとの、出口の爪が開く時刻 */
  releasesByMidi: Map<number, number[]>;
  /** 管ごとの、輪の上の口の蓋を球が通る時刻 (補充) */
  refillsByMidi: Map<number, number[]>;
  /** 物理的にありえない状態 (弾倉が空のまま発音時刻が来た、など)。空でなければならない */
  violations: string[];
  /** 装置の累積稼働量 (秒) */
  machine: (t: number) => number;
  machineRate: (t: number) => number;
  /** コイルの累積回転数 */
  phase: (t: number) => number;
  /** 巻き鍵の角度: 最初に 2 回転巻かれ、演奏中はゼンマイがほどけるのに合わせてゆっくり戻る */
  keyAngle: (t: number) => number;
}

/** 衝突: 速度 v を法線 n の面で反射させる (法線方向の成分だけ反発係数 e 倍に減る) */
export function reflect(v: Vec3, n: Vec3, e: number): Vec3 {
  const dot = v.x * n.x + v.y * n.y + v.z * n.z;
  if (dot >= 0) return { ...v };
  const k = (1 + e) * dot;
  return { x: v.x - k * n.x, y: v.y - k * n.y, z: v.z - k * n.z };
}

function fallAt(p: Vec3, v: Vec3, tau: number): Vec3 {
  return { x: p.x + v.x * tau, y: p.y + v.y * tau - 0.5 * GRAVITY * tau * tau, z: p.z + v.z * tau };
}

/** 等加速度 a・初速 v で距離 s を進む時間 */
function timeToCover(s: number, v: number, a: number): number {
  if (a < 1e-12) return s / v;
  return (-v + Math.sqrt(v * v + 2 * a * s)) / a;
}

/* ---------------- 区間の評価 ---------------- */

const RING_DY_DU = -RING_DROP / RING_STEPS;

/**
 * 時刻 t の鉄球の位置 (と速度)。溜めの中 (台座の内部) にあって見えないときは false。
 */
export function ballState(ch: Pick<Choreography, 'phase' | 'machineRate'>, track: Track, t: number, out: Vec3, vel?: Vec3): boolean {
  const segs = track.segs;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const s = segs[lo];
  const tau = Math.max(0, Math.min(t, s.t1) - s.t0);
  const v = vel ?? { x: 0, y: 0, z: 0 };
  switch (s.k) {
    case 'rest':
      out.x = s.p.x;
      out.y = s.p.y;
      out.z = s.p.z;
      v.x = v.y = v.z = 0;
      return true;
    case 'fall':
      out.x = s.p.x + s.v.x * tau;
      out.y = s.p.y + s.v.y * tau - 0.5 * GRAVITY * tau * tau;
      out.z = s.p.z + s.v.z * tau;
      v.x = s.v.x;
      v.y = s.v.y - GRAVITY * tau;
      v.z = s.v.z;
      return true;
    case 'line': {
      const d = s.v * tau + 0.5 * s.a * tau * tau;
      const sp = s.v + s.a * tau;
      out.x = s.p.x + s.d.x * d;
      out.y = s.p.y + s.d.y * d;
      out.z = s.p.z + s.d.z * d;
      v.x = s.d.x * sp;
      v.y = s.d.y * sp;
      v.z = s.d.z * sp;
      return true;
    }
    case 'ring': {
      const u = (s.v * tau + 0.5 * s.a * tau * tau) / RING_DS_DU;
      const a = ringAngle(u);
      out.x = Math.cos(a) * TUBE_R;
      out.y = ringY(u);
      out.z = Math.sin(a) * TUBE_R;
      const du = (s.v + s.a * tau) / RING_DS_DU;
      v.x = -Math.sin(a) * TUBE_R * STEP_ANGLE * du;
      v.y = RING_DY_DU * du;
      v.z = Math.cos(a) * TUBE_R * STEP_ANGLE * du;
      return true;
    }
    case 'lift': {
      const y = LIFT_BOTTOM_Y + LIFT_PITCH * (ch.phase(Math.min(t, s.t1)) - s.j);
      out.x = Math.cos(LANE_ANGLE) * LANE_R;
      out.y = y;
      out.z = Math.sin(LANE_ANGLE) * LANE_R;
      v.x = v.z = 0;
      v.y = t < s.t1 ? LIFT_PITCH * LIFT_RATE * ch.machineRate(t) : 0;
      return true;
    }
    case 'hidden':
      return false;
  }
}

/* ---------------- 部分の軌道 ---------------- */

/** 漏斗の上の点 (半径 r, 方角 a) に載った球の中心 */
function onFloor(a: number, r: number): Vec3 {
  return polar(a, r, floorY(r) + FLOOR_BALL_DY);
}

/** 漏斗に落ちるまでの時間 (球は自分の鉛直面の中を動く) */
function timeToFloor(p: Vec3, v: Vec3): number {
  const r0 = Math.hypot(p.x, p.z);
  const vr = (v.x * p.x + v.z * p.z) / r0;
  const A = PLINTH_TOP - CASING_R * FLOOR_SLOPE + FLOOR_BALL_DY;
  const c0 = A + FLOOR_SLOPE * r0 - p.y;
  const b = FLOOR_SLOPE * vr - v.y;
  return (-b + Math.sqrt(b * b - 2 * GRAVITY * c0)) / GRAVITY;
}

/**
 * 漏斗を中心へ転がり、溜めの穴に落ちて見えなくなるまで。
 * 消える時刻を返す。
 */
function rollToHole(segs: Seg[], a: number, r0: number, t0: number, v0: number): number {
  const d = { x: -Math.cos(a) * FLOOR_DIR.inward, y: -FLOOR_DIR.down, z: -Math.sin(a) * FLOOR_DIR.inward };
  const p = onFloor(a, r0);
  const L = (r0 - HOLE_R) / FLOOR_DIR.inward;
  const tau = timeToCover(L, v0, FLOOR_ACCEL);
  segs.push({ k: 'line', t0, t1: t0 + tau, p, d, v: v0, a: FLOOR_ACCEL });
  const sp = v0 + FLOOR_ACCEL * tau;
  const edge = { x: p.x + d.x * L, y: p.y + d.y * L, z: p.z + d.z * L };
  const vel = { x: d.x * sp, y: d.y * sp, z: d.z * sp };
  // 穴の縁から落ち、球全体が漏斗の面より下に隠れるまで
  const dy = edge.y - (floorY(HOLE_R) - BALL_R - 0.02);
  const tau2 = (vel.y + Math.sqrt(vel.y * vel.y + 2 * GRAVITY * dy)) / GRAVITY;
  const t1 = t0 + tau;
  segs.push({ k: 'fall', t0: t1, t1: t1 + tau2, p: edge, v: vel });
  segs.push({ k: 'hidden', t0: t1 + tau2, t1: Infinity });
  return t1 + tau2;
}

/** 爪が開いてから、バーを打ち、漏斗を転がって溜めに消えるまで */
function strikePath(note: NoteEvent, segs: Seg[]): { impactIn: Vec3; impactOut: Vec3; hideAt: number } {
  const midi = note.midi;
  const a = barAngle(midi);
  const u = { x: Math.cos(a), y: 0, z: Math.sin(a) };
  const release = note.time - DROP_TIME;
  // 1. 静止状態から自由落下
  segs.push({ k: 'fall', t0: release, t1: note.time, p: gatePoint(midi), v: { x: 0, y: 0, z: 0 } });
  const impactIn = { x: 0, y: -GRAVITY * DROP_TIME, z: 0 };
  // 2. バー外端の角で跳ね返る。接触点の法線は外側へ傾いている
  const s = EDGE_OFFSET;
  const c = Math.sqrt(1 - s * s);
  const impactOut = reflect(impactIn, { x: u.x * s, y: c, z: u.z * s }, RESTITUTION_BAR);
  let p = contactPoint(midi);
  let v = impactOut;
  let t = note.time;
  const vr = v.x * u.x + v.z * u.z;
  const r0 = p.x * u.x + p.z * u.z;
  const tWall = vr > 0 ? (CASING_R - BALL_R - r0) / vr : Infinity;
  if (tWall < timeToFloor(p, v)) {
    segs.push({ k: 'fall', t0: t, t1: t + tWall, p, v });
    p = fallAt(p, v, tWall);
    // 3. ガラスの内面 (法線は中心向き) で跳ね返る
    v = reflect({ x: v.x, y: v.y - GRAVITY * tWall, z: v.z }, { x: -u.x, y: 0, z: -u.z }, RESTITUTION_GLASS);
    t += tWall;
  }
  // 4. フェルトの漏斗に落ちて止まる
  const tFall = timeToFloor(p, v);
  segs.push({ k: 'fall', t0: t, t1: t + tFall, p, v });
  const landed = fallAt(p, v, tFall);
  t += tFall;
  // 5. 中心へ転がって溜めの穴へ
  const hideAt = rollToHole(segs, a, Math.hypot(landed.x, landed.z), t, 0);
  return { impactIn, impactOut, hideAt };
}

/* ---------------- 時刻順のイベント ---------------- */

class EventQueue {
  private readonly heap: { t: number; n: number; fn: () => void }[] = [];
  private n = 0;
  push(t: number, fn: () => void): void {
    const h = this.heap;
    h.push({ t, n: this.n++, fn });
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(i, p)) {
        [h[i], h[p]] = [h[p], h[i]];
        i = p;
      } else break;
    }
  }
  pop(): (() => void) | undefined {
    const h = this.heap;
    if (h.length === 0) return undefined;
    const top = h[0];
    const end = h.pop()!;
    if (h.length > 0) {
      h[0] = end;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && this.less(l, m)) m = l;
        if (r < h.length && this.less(r, m)) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return top.fn;
  }
  private less(a: number, b: number): boolean {
    const x = this.heap[a];
    const y = this.heap[b];
    return x.t < y.t || (x.t === y.t && x.n < y.n);
  }
}

interface MagEntry {
  track: Track;
  landT: number;
  /** 弾倉の中の段 (0 = 爪の上) */
  idx: number;
}

function countAtOrBefore(sorted: number[], t: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function countBefore(sorted: number[], t: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function buildChoreography(notesIn: readonly NoteEvent[]): Choreography {
  const notes = [...notesIn].sort((a, b) => a.time - b.time);
  const last = notes[notes.length - 1].time;
  const tEnd = last + 12;
  const machineRate = (t: number) => smoothstep(-3, -1.5, t) * (1 - smoothstep(last + 2, last + 7, t));
  const machine = createIntegralTable(T_BEGIN, tEnd, machineRate, 0.01);
  const machineTotal = machine(tEnd);
  const phase = (t: number) => LIFT_RATE * machine(t);
  const phaseMax = phase(tEnd);
  /** コイルの回転数が x に達する時刻 (止まった後なら Infinity) */
  const phaseInv = (x: number): number => {
    if (x > phaseMax - 1e-9) return Infinity;
    let lo = T_BEGIN;
    let hi = tEnd;
    for (let i = 0; i < 64; i++) {
      const mid = (lo + hi) / 2;
      if (phase(mid) < x) lo = mid;
      else hi = mid;
    }
    return hi;
  };

  const tracks: Track[] = [];
  const newTrack = (first: Seg): Track => {
    const tr = { id: tracks.length, segs: [first] };
    tracks.push(tr);
    return tr;
  };
  const close = (tr: Track, t: number) => {
    tr.segs[tr.segs.length - 1].t1 = t;
  };

  const violations: string[] = [];
  const strikes: Strike[] = [];
  const releasesByMidi = new Map<number, number[]>();
  const refillsByMidi = new Map<number, number[]>();
  const landings = new Map<number, number[]>();
  const assigned = new Map<number, number>();
  const mags = new Map<number, MagEntry[]>();
  const gateOf = new Map<number, Vec3>();
  for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
    releasesByMidi.set(midi, []);
    refillsByMidi.set(midi, []);
    landings.set(midi, []);
    assigned.set(midi, 0);
    const g = gatePoint(midi);
    gateOf.set(midi, g);
    const mag: MagEntry[] = [];
    for (let i = 0; i < MAG_K; i++) {
      const track = newTrack({ k: 'rest', t0: T_BEGIN, t1: Infinity, p: { x: g.x, y: g.y + 2 * BALL_R * i, z: g.z } });
      mag.push({ track, landT: -Infinity, idx: i });
    }
    mags.set(midi, mag);
  }
  for (const n of notes) releasesByMidi.get(n.midi)!.push(n.time - DROP_TIME);

  /** 時刻 t に弾倉へ落ちてきた球が載る段 */
  const slotIndexAt = (midi: number, t: number) =>
    MAG_K + countBefore(landings.get(midi)!, t) - countAtOrBefore(releasesByMidi.get(midi)!.map((r) => r + ESC_DELAY), t);
  /** 弾倉が 1 段下がっている最中には着地させない */
  const shifting = (midi: number, t: number) =>
    releasesByMidi.get(midi)!.some((r) => t > r + ESC_DELAY - 0.01 && t < r + ESC_DELAY + SHIFT_TIME + 0.01);

  const q = new EventQueue();
  const sump: { track: Track; avail: number }[] = [];

  // 頂上からの樋と、輪の上の運動
  const ledgeD = { x: Math.cos(LANE_ANGLE), y: 0, z: Math.sin(LANE_ANGLE) };
  const ledgeT = LEDGE_LEN / KICK_SPEED;
  const chuteD = {
    x: CHUTE_END.x - LEDGE_END.x,
    y: CHUTE_END.y - LEDGE_END.y,
    z: CHUTE_END.z - LEDGE_END.z,
  };
  const chuteL = Math.hypot(chuteD.x, chuteD.y, chuteD.z);
  chuteD.x /= chuteL;
  chuteD.y /= chuteL;
  chuteD.z /= chuteL;
  const chuteA = ROLL_FACTOR * GRAVITY * -chuteD.y;
  const chuteT = timeToCover(chuteL, KICK_SPEED, chuteA);
  const chuteV = KICK_SPEED + chuteA * chuteT;

  const onTop = (track: Track, t: number) => {
    track.segs.push({ k: 'line', t0: t, t1: t + ledgeT, p: CHUTE_START, d: ledgeD, v: KICK_SPEED, a: 0 });
    track.segs.push({ k: 'line', t0: t + ledgeT, t1: t + ledgeT + chuteT, p: LEDGE_END, d: chuteD, v: KICK_SPEED, a: chuteA });
    const tr0 = t + ledgeT + chuteT;
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const u = ringU(midi);
      const tk = tr0 + timeToCover(u * RING_DS_DU, chuteV, RING_ACCEL);
      const pending = countAtOrBefore(releasesByMidi.get(midi)!, tk - FLAP_LEAD) - assigned.get(midi)!;
      if (pending <= 0) continue;
      const g = gateOf.get(midi)!;
      const y0 = ringY(u);
      let idx = slotIndexAt(midi, tk);
      let tL = tk;
      for (let it = 0; it < 8; it++) {
        const h = y0 - (g.y + 2 * BALL_R * idx);
        tL = tk + Math.sqrt((2 * Math.max(0, h)) / GRAVITY);
        const idx2 = slotIndexAt(midi, tL);
        if (idx2 === idx) break;
        idx = idx2;
      }
      if (shifting(midi, tL)) continue;
      track.segs.push({ k: 'ring', t0: tr0, t1: tk, v: chuteV, a: RING_ACCEL });
      track.segs.push({ k: 'fall', t0: tk, t1: tL, p: ringPoint(u), v: { x: 0, y: 0, z: 0 } });
      track.segs.push({ k: 'rest', t0: tL, t1: Infinity, p: { x: g.x, y: g.y + 2 * BALL_R * idx, z: g.z } });
      landings.get(midi)!.push(tL);
      assigned.set(midi, assigned.get(midi)! + 1);
      refillsByMidi.get(midi)!.push(tk);
      mags.get(midi)!.push({ track, landT: tL, idx });
      return;
    }
    // どの管にも入らなかった: 輪の終点から溢れ管を落ち、漏斗へ
    const te = tr0 + timeToCover(RING_STEPS * RING_DS_DU, chuteV, RING_ACCEL);
    track.segs.push({ k: 'ring', t0: tr0, t1: te, v: chuteV, a: RING_ACCEL });
    const pe = ringPoint(RING_STEPS);
    const yb = floorY(TUBE_R) + FLOOR_BALL_DY;
    const tf = Math.sqrt((2 * (pe.y - yb)) / GRAVITY);
    track.segs.push({ k: 'fall', t0: te, t1: te + tf, p: pe, v: { x: 0, y: 0, z: 0 } });
    const hideAt = rollToHole(track.segs, OVERFLOW_ANGLE, TUBE_R, te + tf, ELBOW_SPEED);
    q.push(hideAt + SUMP_TIME, () => sump.push({ track, avail: hideAt + SUMP_TIME }));
  };

  // 初期状態: リフトは球で満ちている
  for (let j = 0; j > -LIFT_SPAN; j--) {
    const tTop = phaseInv(j + LIFT_SPAN);
    const track = newTrack({ k: 'lift', t0: T_BEGIN, t1: tTop, j });
    if (Number.isFinite(tTop)) q.push(tTop, () => onTop(track, tTop));
  }
  for (let i = 0; i < SUMP_INITIAL; i++) {
    sump.push({ track: newTrack({ k: 'hidden', t0: T_BEGIN, t1: Infinity }), avail: T_BEGIN });
  }

  const onSlot = (j: number, t: number) => {
    if (sump.length > 0 && sump[0].avail <= t) {
      const { track } = sump.shift()!;
      close(track, t);
      const tTop = phaseInv(j + LIFT_SPAN);
      track.segs.push({ k: 'lift', t0: t, t1: tTop, j });
      if (Number.isFinite(tTop)) q.push(tTop, () => onTop(track, tTop));
    }
    const next = phaseInv(j + 1);
    if (Number.isFinite(next)) q.push(next, () => onSlot(j + 1, next));
  };
  const firstSlot = phaseInv(1);
  q.push(firstSlot, () => onSlot(1, firstSlot));

  for (const note of notes) {
    const r = note.time - DROP_TIME;
    q.push(r, () => {
      const midi = note.midi;
      const mag = mags.get(midi)!;
      const front = mag.shift();
      if (!front) {
        violations.push(`magazine ${midi} empty at ${r.toFixed(3)}`);
        return;
      }
      if (front.landT > r || front.idx !== 0) violations.push(`magazine ${midi} not ready at ${r.toFixed(3)}`);
      close(front.track, r);
      const { impactIn, impactOut, hideAt } = strikePath(note, front.track.segs);
      strikes.push({ note, track: front.track, release: r, impactIn, impactOut, hideAt });
      q.push(hideAt + SUMP_TIME, () => sump.push({ track: front.track, avail: hideAt + SUMP_TIME }));
      // 爪が閉じたあとでピンが外れ、残りの球が 1 段下がる
      const s = r + ESC_DELAY;
      q.push(s, () => {
        const g = gateOf.get(midi)!;
        for (const e of mags.get(midi)!) {
          if (e.landT > s) continue;
          if (e.idx < 1) {
            violations.push(`magazine ${midi} shift underflow at ${s.toFixed(3)}`);
            continue;
          }
          close(e.track, s);
          e.track.segs.push({ k: 'fall', t0: s, t1: s + SHIFT_TIME, p: { x: g.x, y: g.y + 2 * BALL_R * e.idx, z: g.z }, v: { x: 0, y: 0, z: 0 } });
          e.idx--;
          e.track.segs.push({ k: 'rest', t0: s + SHIFT_TIME, t1: Infinity, p: { x: g.x, y: g.y + 2 * BALL_R * e.idx, z: g.z } });
        }
      });
    });
  }

  for (let fn = q.pop(); fn; fn = q.pop()) fn();

  strikes.sort((a, b) => a.note.time - b.note.time || a.note.id - b.note.id);
  return {
    tracks,
    strikes,
    releasesByMidi,
    refillsByMidi,
    violations,
    machine,
    machineRate,
    phase,
    keyAngle: (t: number) => -Math.PI * 4 * smoothstep(-3.8, -2.4, t) + (Math.PI * 4 * machine(t)) / machineTotal,
  };
}
