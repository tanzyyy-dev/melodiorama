import { smoothstep } from '../../core/math';
import { ballisticAt } from '../../core/motion/ballistic';
import type { NoteEvent } from '../../core/timeline/types';
import { lastIndexAtOrBefore } from '../../core/timeline/types';
import {
  CASING_R,
  DROP_TIME,
  EDGE_OFFSET,
  GRAVITY,
  GUTTER_Y,
  RESTITUTION_BAR,
  RESTITUTION_GLASS,
  ballRadius,
  barAngle,
  barCenterR,
  barTopY,
  contactPoint,
  gatePoint,
  strikePoint,
  type Vec3,
} from './layout';
import { VOICE_RUN } from './score';

/**
 * 振り付け: 楽譜から各音の「打ち手」と、その動きを事前計算する。
 *
 * ・ほとんどの音は鉄球が打つ。鉄球はバーの真上の管の出口で静止しており、
 *   発音時刻の DROP_TIME 秒前に放されて自由落下し、ちょうど発音時刻にバーの角を打つ。
 *   打撃後は反発係数と接触面の向きに従って外側へそれ、ガラスケースで跳ね返って樋に落ちる。
 *   すべての区間が放物運動なので、位置は音楽時刻 t から直接計算できる。
 * ・属音保続 (第 24〜31 小節) のバスの G は、カムで持ち上げられたハンマーが
 *   重力で落ちて打つ。
 */
export type Performer = 'ball' | 'hammer';

export function performerOf(note: Pick<NoteEvent, 'bar' | 'voice'>): Performer {
  return note.voice === 1 && note.bar >= 24 && note.bar <= 31 ? 'hammer' : 'ball';
}

export interface Segment {
  t0: number;
  t1: number;
  p0: Vec3;
  v0: Vec3;
  /** 樋の中で静止している */
  rest: boolean;
}

export interface BallFlight {
  note: NoteEvent;
  midi: number;
  radius: number;
  /** 管の出口の爪が開く時刻 */
  release: number;
  /** 打撃直前・直後の速度 (検証用) */
  impactIn: Vec3;
  impactOut: Vec3;
  segments: Segment[];
  /** 樋の排出口に消える時刻 */
  end: number;
}

const DRAIN_TIME = 0.35;

function radialDir(midi: number): Vec3 {
  const a = barAngle(midi);
  return { x: Math.cos(a), y: 0, z: Math.sin(a) };
}

/** 衝突: 速度 v を法線 n の面で反射させる (法線方向の成分だけ反発係数 e 倍に減る) */
export function reflect(v: Vec3, n: Vec3, e: number): Vec3 {
  const dot = v.x * n.x + v.y * n.y + v.z * n.z;
  if (dot >= 0) return { ...v };
  const k = (1 + e) * dot;
  return { x: v.x - k * n.x, y: v.y - k * n.y, z: v.z - k * n.z };
}

/** 放物運動で高さ y まで下降して到達する時間 */
function timeToHeight(y0: number, vy: number, y: number): number {
  const a = 0.5 * GRAVITY;
  const disc = vy * vy + 4 * a * (y0 - y);
  return (vy + Math.sqrt(Math.max(0, disc))) / (2 * a);
}

export function buildBallFlight(note: NoteEvent): BallFlight {
  const midi = note.midi;
  const R = ballRadius(midi);
  const u = radialDir(midi);
  const gate = gatePoint(midi);
  const contact = contactPoint(midi);
  const release = note.time - DROP_TIME;
  const segments: Segment[] = [];

  // 1. 管の出口から静止状態で放され、自由落下する
  segments.push({ t0: release, t1: note.time, p0: gate, v0: { x: 0, y: 0, z: 0 }, rest: false });
  const impactIn = { x: 0, y: -GRAVITY * DROP_TIME, z: 0 };

  // 2. バー外端の角で跳ね返る。接触点の法線は外側へ傾いている
  const s = EDGE_OFFSET;
  const c = Math.sqrt(1 - s * s);
  const n = { x: u.x * s, y: c, z: u.z * s };
  const impactOut = reflect(impactIn, n, RESTITUTION_BAR);
  const ground = GUTTER_Y + R;
  let p = contact;
  let v = impactOut;
  let t = note.time;

  // ガラスケースに当たるか、先に樋に着くか
  const vr = v.x * u.x + v.z * u.z;
  const r0 = p.x * u.x + p.z * u.z;
  const tWall = vr > 0 ? (CASING_R - R - r0) / vr : Infinity;
  const tGround = timeToHeight(p.y, v.y, ground);
  if (tWall < tGround) {
    segments.push({ t0: t, t1: t + tWall, p0: p, v0: v, rest: false });
    p = ballisticAt(p, v, tWall, GRAVITY, { x: 0, y: 0, z: 0 });
    // 3. ガラスの内面 (法線は中心向き) で跳ね返る
    v = reflect({ x: v.x, y: v.y - GRAVITY * tWall, z: v.z }, { x: -u.x, y: 0, z: -u.z }, RESTITUTION_GLASS);
    t += tWall;
  }
  const tFall = timeToHeight(p.y, v.y, ground);
  segments.push({ t0: t, t1: t + tFall, p0: p, v0: v, rest: false });
  const landed = ballisticAt(p, v, tFall, GRAVITY, { x: 0, y: 0, z: 0 });
  t += tFall;
  // 4. 樋に落ち着き、排出口へ消える (中央のリフトへ戻る)
  segments.push({ t0: t, t1: t + DRAIN_TIME, p0: landed, v0: { x: 0, y: 0, z: 0 }, rest: true });

  return { note, midi, radius: R, release, impactIn, impactOut, segments, end: t + DRAIN_TIME };
}

/** 時刻 t の鉄球の位置。見えていなければ false */
export function ballPosition(flight: BallFlight, t: number, out: Vec3): boolean {
  if (t < flight.release || t > flight.end) return false;
  const segs = flight.segments;
  let i = 0;
  while (i < segs.length - 1 && t > segs[i].t1) i++;
  const s = segs[i];
  if (s.rest) {
    out.x = s.p0.x;
    out.y = s.p0.y;
    out.z = s.p0.z;
    return true;
  }
  ballisticAt(s.p0, s.v0, t - s.t0, GRAVITY, out);
  return true;
}

/** 排出口に沈んでいく大きさ (1 → 0) */
export function ballScale(flight: BallFlight, t: number): number {
  return 1 - smoothstep(flight.end - DRAIN_TIME * 0.6, flight.end, t);
}

/* ---------------- カム式ハンマー ---------------- */

export interface HammerPlan {
  hits: number[];
  midi: number;
  /** 回転軸 (中央の柱に取り付け) */
  pivot: Vec3;
  /** 腕の向き (水平の単位ベクトル) */
  dir: Vec3;
  /** 軸から槌頭の中心までの長さ */
  length: number;
  headRadius: number;
  /** カムが持ち上げる角度 */
  liftAngle: number;
  /** 持ち上げた角度から自由落下してバーに届くまでの時間 */
  fallTime: number;
  /** 使わないときに柱に沿って畳んでおく角度 */
  stowAngle: number;
  deployStart: number;
  deployEnd: number;
  retractStart: number;
  retractEnd: number;
}

export const HAMMER_PIVOT_R = 0.17;

export function planHammer(hitNotes: NoteEvent[]): HammerPlan | null {
  if (hitNotes.length === 0) return null;
  const midi = hitNotes[0].midi;
  const headRadius = 0.055;
  const dir = radialDir(midi);
  const length = barCenterR(midi) - HAMMER_PIVOT_R;
  const pivot = { x: dir.x * HAMMER_PIVOT_R, y: barTopY(midi) + headRadius, z: dir.z * HAMMER_PIVOT_R };
  const liftAngle = 0.5;
  // 槌頭は円弧に沿って落ちる。小さな角度では角加速度 ≈ g / ℓ
  const fallTime = Math.sqrt((2 * liftAngle * length) / GRAVITY);
  const hits = hitNotes.map((n) => n.time);
  const first = hits[0];
  const last = hits[hits.length - 1];
  return {
    hits,
    midi,
    pivot,
    dir,
    length,
    headRadius,
    liftAngle,
    fallTime,
    stowAngle: 1.45,
    deployStart: first - 3.4,
    deployEnd: first - 1.6,
    retractStart: last + 1.2,
    retractEnd: last + 3.2,
  };
}

/**
 * ハンマーの腕の角度 (0 = 槌頭がバー中央に接する)。
 * カムがゆっくり持ち上げ、発音の fallTime 秒前に放す。放された槌は重力で
 * 加速しながら落ち (角度は経過時間の 2 乗で減る)、発音時刻にバーを打つ。
 * 打撃の直後にカムが捕まえて持ち上げるので、槌がバーの響きを止めることはない。
 */
export function hammerAngle(plan: HammerPlan, t: number): number {
  const { hits, liftAngle: A, fallTime: T, stowAngle } = plan;
  const first = hits[0];
  const last = hits[hits.length - 1];
  if (t <= plan.deployStart) return stowAngle;
  if (t < plan.deployEnd) return stowAngle + (A - stowAngle) * smoothstep(plan.deployStart, plan.deployEnd, t);
  const fall = (tHit: number) => {
    const u = (t - (tHit - T)) / T;
    return A * (1 - u * u);
  };
  if (t < first) return t < first - T ? A : fall(first);
  if (t >= last) {
    if (t < plan.retractStart) return A * smoothstep(last, last + 0.6, t);
    return A + (stowAngle - A) * smoothstep(plan.retractStart, plan.retractEnd, t);
  }
  const i = lastIndexAtOrBefore(hits, t);
  const next = hits[i + 1];
  if (t >= next - T) return fall(next);
  return A * smoothstep(hits[i], hits[i] + Math.min(0.6, next - T - hits[i]), t);
}

export function hammerHead(plan: HammerPlan, angle: number, out: Vec3): Vec3 {
  const h = Math.cos(angle) * plan.length;
  out.x = plan.pivot.x + plan.dir.x * h;
  out.y = plan.pivot.y + Math.sin(angle) * plan.length;
  out.z = plan.pivot.z + plan.dir.z * h;
  return out;
}

/* ---------------- 和声の軌跡 (Harmony lattice) ---------------- */

export interface LatticeSegment {
  a: Vec3;
  b: Vec3;
  midiA: number;
  midiB: number;
  time: number;
}

/**
 * 各小節で続けて鳴った音の打点どうしを結ぶ光の糸。曲が進むにつれて張られていき、
 * 終止和音のあと真上から見ると、楽曲全体の和声が一枚の模様として現れる。
 * (装置の部品ではなく、音の関係を示す光の演出)
 */
export function buildLattice(notes: readonly NoteEvent[]): LatticeSegment[] {
  const byBar = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    const list = byBar.get(n.bar) ?? [];
    list.push(n);
    byBar.set(n.bar, list);
  }
  const segs: LatticeSegment[] = [];
  for (const [, list] of [...byBar.entries()].sort((x, y) => x[0] - y[0])) {
    const seq = list.filter((n) => n.step < 8 || n.voice === VOICE_RUN).sort((x, y) => x.time - y.time);
    const seen = new Set<string>();
    for (let i = 1; i < seq.length; i++) {
      const p = seq[i - 1];
      const q = seq[i];
      if (p.midi === q.midi) continue;
      const key = p.midi < q.midi ? `${p.midi}-${q.midi}` : `${q.midi}-${p.midi}`;
      if (seen.has(key)) continue;
      seen.add(key);
      segs.push({ a: strikePoint(p.midi), b: strikePoint(q.midi), midiA: p.midi, midiB: q.midi, time: q.time });
    }
  }
  return segs;
}

/* ---------------- 全体 ---------------- */

export interface Choreography {
  balls: BallFlight[];
  hammer: HammerPlan | null;
  lattice: LatticeSegment[];
  /** 管ごとの鉄球の放出時刻 (爪の開閉と、管の中の球の繰り下がり) */
  releasesByMidi: Map<number, number[]>;
}

export function buildChoreography(notes: readonly NoteEvent[]): Choreography {
  const balls: BallFlight[] = [];
  const hammerNotes: NoteEvent[] = [];
  for (const n of notes) {
    if (performerOf(n) === 'hammer') hammerNotes.push(n);
    else balls.push(buildBallFlight(n));
  }
  balls.sort((a, b) => a.release - b.release);
  const releasesByMidi = new Map<number, number[]>();
  for (const b of balls) {
    const list = releasesByMidi.get(b.midi) ?? [];
    list.push(b.release);
    releasesByMidi.set(b.midi, list);
  }
  return { balls, hammer: planHammer(hammerNotes), lattice: buildLattice(notes), releasesByMidi };
}
