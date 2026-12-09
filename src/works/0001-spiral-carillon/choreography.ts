import type { NoteEvent } from '../../core/timeline/types';
import { lastIndexAtOrBefore } from '../../core/timeline/types';
import {
  BAR_THICKNESS,
  BOWL_Y,
  EMITTER,
  GRAVITY,
  barAngle,
  barTipR,
  barY,
  contactPoint,
  strikePoint,
  type Vec3,
} from './layout';
import { VOICE_RUN } from './score';

/**
 * 振り付け: 楽譜から「どのビー玉 (または振り子) がどの音を打つか」と、
 * その軌道を事前計算する。すべての軌道は発音時刻ちょうどにバーへ届くよう
 * 放物線を逆算して作るため、映像は音楽時刻 t だけで一意に決まる。
 */
export type MarbleKind = 'gold' | 'bronzeA' | 'bronzeB' | 'glassA' | 'glassB';
export type Performer = MarbleKind | 'pendulum';

export const MARBLE_KINDS: readonly MarbleKind[] = ['gold', 'bronzeA', 'bronzeB', 'glassA', 'glassB'];

export const MARBLE_RADIUS: Record<MarbleKind, number> = {
  gold: 0.062,
  bronzeA: 0.072,
  bronzeB: 0.064,
  glassA: 0.054,
  glassB: 0.054,
};

/**
 * 曲の進行に合わせた配役。新しい仕掛けが段階的に現れる:
 *   1–4    金のビー玉が一つですべての音を奏でる
 *   5–11   銅のビー玉が左手 (バス) を受け持つ
 *   12–23  ガラスのビー玉が加わり、5 つの声部それぞれに 1 つずつ
 *   24–31  属音保続: 天井から降りてくる振り子がバスの G を打つ
 *   32     振り子が去り、銅のビー玉が戻る
 *   33–34  金のビー玉の独奏 (カデンツァ)
 *   35     全員が終止和音に集まる
 */
export function performerOf(note: Pick<NoteEvent, 'bar' | 'voice'>): Performer {
  const { bar, voice } = note;
  if (bar <= 4) return 'gold';
  if (bar <= 11) return voice <= 2 ? 'bronzeA' : 'gold';
  if (bar <= 32) {
    if (voice === 1) return bar >= 24 && bar <= 31 ? 'pendulum' : 'bronzeA';
    if (voice === 2) return 'bronzeB';
    if (voice === 3) return 'glassA';
    if (voice === 4) return 'glassB';
    return 'gold';
  }
  if (bar <= 34) {
    if (voice === 1) return 'bronzeA';
    if (voice === 2) return 'bronzeB';
    if (voice === VOICE_RUN) return 'gold';
  }
  const finalCast: Performer[] = ['bronzeA', 'bronzeB', 'gold', 'glassA', 'glassB'];
  return finalCast[voice - 1];
}

export interface FlightSegment {
  t0: number;
  t1: number;
  p0: Vec3;
  /** 飛行中の初速。休止中は 0 */
  v0: Vec3;
  rest: boolean;
  /** 休止中に乗っているバー */
  midi: number | null;
}

export interface MarblePath {
  kind: MarbleKind;
  radius: number;
  segments: FlightSegment[];
  /** 出現 (ランタンから出る) 時刻 */
  appearTimes: number[];
  /** 受け皿に落ちて消える時刻 */
  vanishTimes: number[];
  hits: NoteEvent[];
}

/** これより長い休みがあれば一度退場して受け皿に戻る */
const STINT_GAP = 2.5;

export function solveLaunch(p0: Vec3, p1: Vec3, duration: number): Vec3 {
  return {
    x: (p1.x - p0.x) / duration,
    y: (p1.y - p0.y) / duration + 0.5 * GRAVITY * duration,
    z: (p1.z - p0.z) / duration,
  };
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** 休符のあとの跳躍時間: 距離が長いほど少し長く、ただし音の間隔を超えない */
export function hopDuration(gap: number, dist: number): number {
  const ideal = Math.min(0.46, 0.25 + dist * 0.06);
  return gap - ideal < 0.03 ? gap : ideal;
}

function entryDuration(target: Vec3): number {
  const drop = Math.max(0, EMITTER.y - target.y);
  return Math.min(1.2, Math.max(0.6, 0.3 + Math.sqrt((2 * drop) / GRAVITY)));
}

const BOWL_SPOTS: Record<MarbleKind, number> = { gold: 0, bronzeA: 1.3, bronzeB: 2.6, glassA: 3.9, glassB: 5.2 };

function buildPath(kind: MarbleKind, hits: NoteEvent[], lastNoteTime: number): MarblePath {
  const radius = MARBLE_RADIUS[kind];
  const segments: FlightSegment[] = [];
  const appearTimes: number[] = [];
  const vanishTimes: number[] = [];

  // 休みの長さで「出番」に分ける
  const stints: NoteEvent[][] = [];
  for (const h of hits) {
    const cur = stints[stints.length - 1];
    if (cur && h.time - cur[cur.length - 1].time <= STINT_GAP) cur.push(h);
    else stints.push([h]);
  }

  for (const stint of stints) {
    const first = stint[0];
    const p1 = contactPoint(first.midi, radius);
    const dEntry = entryDuration(p1);
    const tAppear = first.time - dEntry;
    appearTimes.push(tAppear);
    segments.push({ t0: tAppear, t1: first.time, p0: { ...EMITTER }, v0: solveLaunch(EMITTER, p1, dEntry), rest: false, midi: null });

    for (let i = 0; i < stint.length - 1; i++) {
      const a = stint[i];
      const b = stint[i + 1];
      const pa = contactPoint(a.midi, radius);
      const pb = contactPoint(b.midi, radius);
      const gap = b.time - a.time;
      const hop = hopDuration(gap, distance(pa, pb));
      if (hop < gap) {
        segments.push({ t0: a.time, t1: b.time - hop, p0: pa, v0: { x: 0, y: 0, z: 0 }, rest: true, midi: a.midi });
      }
      segments.push({ t0: b.time - hop, t1: b.time, p0: pa, v0: solveLaunch(pa, pb, hop), rest: false, midi: null });
    }

    const last = stint[stint.length - 1];
    const pl = contactPoint(last.midi, radius);
    if (last.time >= lastNoteTime - 0.2) {
      // 終止和音: そのまま留まり、響きが消えるのを見届ける
      segments.push({ t0: last.time, t1: Infinity, p0: pl, v0: { x: 0, y: 0, z: 0 }, rest: true, midi: last.midi });
      vanishTimes.push(Infinity);
    } else {
      // 退場: 少し休んでから吹き抜けへ跳び、底の受け皿へ落ちる
      const leave = last.time + 0.14;
      segments.push({ t0: last.time, t1: leave, p0: pl, v0: { x: 0, y: 0, z: 0 }, rest: true, midi: last.midi });
      const spot = BOWL_SPOTS[kind];
      const bowl = { x: Math.cos(spot) * 0.12, y: BOWL_Y + radius, z: Math.sin(spot) * 0.12 };
      const dExit = Math.min(1.1, Math.max(0.55, Math.sqrt((2 * Math.max(0.2, pl.y - bowl.y)) / GRAVITY) + 0.25));
      segments.push({ t0: leave, t1: leave + dExit, p0: pl, v0: solveLaunch(pl, bowl, dExit), rest: false, midi: null });
      vanishTimes.push(leave + dExit);
    }
  }
  return { kind, radius, segments, appearTimes, vanishTimes, hits };
}

/**
 * 時刻 t のビー玉の位置を out に書き込む。
 * 見えていない (出番の外) なら false を返す。
 */
export function marblePosition(path: MarblePath, t: number, out: Vec3, vel?: Vec3): boolean {
  const segs = path.segments;
  if (segs.length === 0 || t < segs[0].t0) return false;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const s = segs[lo];
  if (t > s.t1) return false; // 退場後、次の出番の前
  if (s.rest) {
    // バーの上で静止している (音が響いている間)
    out.x = s.p0.x;
    out.y = s.p0.y;
    out.z = s.p0.z;
    if (vel) vel.x = vel.y = vel.z = 0;
    return true;
  }
  const tau = t - s.t0;
  out.x = s.p0.x + s.v0.x * tau;
  out.y = s.p0.y + s.v0.y * tau - 0.5 * GRAVITY * tau * tau;
  out.z = s.p0.z + s.v0.z * tau;
  if (vel) {
    vel.x = s.v0.x;
    vel.y = s.v0.y - GRAVITY * tau;
    vel.z = s.v0.z;
  }
  return true;
}

/** 現在の出番の出現時刻・消滅時刻 (表示の拡大縮小用) */
export function currentStint(path: MarblePath, t: number): { appear: number; vanish: number } | null {
  const i = lastIndexAtOrBefore(path.appearTimes, t);
  if (i < 0) return null;
  const vanish = path.vanishTimes[i];
  if (t > vanish) return null;
  return { appear: path.appearTimes[i], vanish };
}

/* ---------------- 振り子 ---------------- */

export interface PendulumPlan {
  hits: number[];
  midi: number;
  /** 吊り下げ点 (ランタンの真下) */
  pivot: Vec3;
  /** バーの方向 (水平単位ベクトル) */
  dir: Vec3;
  length: number;
  bobRadius: number;
  /** 打撃時の振れ角 */
  hitAngle: number;
  /** 振り幅 */
  amplitude: number;
  lowerStart: number;
  lowerEnd: number;
  raiseStart: number;
  raiseEnd: number;
}

export interface PendulumState {
  visible: boolean;
  /** ランタンから錘までの長さ */
  length: number;
  angle: number;
}

const LOWER_TIME = 2.4;
const RAISE_TIME = 2.2;

export function planPendulum(hitNotes: NoteEvent[]): PendulumPlan | null {
  if (hitNotes.length === 0) return null;
  const midi = hitNotes[0].midi;
  const bobRadius = 0.1;
  const a = barAngle(midi);
  const dir = { x: Math.cos(a), y: 0, z: Math.sin(a) };
  const pivot = { x: 0, y: EMITTER.y - 0.12, z: 0 };
  const horiz = barTipR(midi) - bobRadius - 0.005;
  const vert = pivot.y - barY(midi);
  const hits = hitNotes.map((n) => n.time);
  const period = hits.length > 1 ? hits[1] - hits[0] : 1.8;
  const first = hits[0];
  const last = hits[hits.length - 1];
  return {
    hits,
    midi,
    pivot,
    dir,
    length: Math.hypot(horiz, vert),
    bobRadius,
    hitAngle: Math.atan2(horiz, vert),
    amplitude: 0.44,
    lowerStart: first - period - LOWER_TIME,
    lowerEnd: first - period,
    raiseStart: last + period,
    raiseEnd: last + period + RAISE_TIME,
  };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return u * u * (3 - 2 * u);
}

/**
 * 振り子の状態。打撃の瞬間に角度 hitAngle (バーの先端に触れる角度) に達し、
 * 弾性衝突で跳ね返って次の打撃まで反対側へ振れる。
 */
export function pendulumState(plan: PendulumPlan, t: number): PendulumState {
  const { hits, hitAngle, amplitude } = plan;
  const short = 0.25;
  if (t < plan.lowerStart || t > plan.raiseEnd) return { visible: false, length: short, angle: 0 };
  if (t < plan.lowerEnd) {
    return { visible: true, length: short + (plan.length - short) * smoothstep(plan.lowerStart, plan.lowerEnd, t), angle: 0 };
  }
  const period = hits.length > 1 ? hits[1] - hits[0] : 1.8;
  const first = hits[0];
  const last = hits[hits.length - 1];
  if (t < first) {
    // 静止から引き戻し、最初の打撃へ
    const u = (t - plan.lowerEnd) / (first - plan.lowerEnd);
    const swing = hitAngle - amplitude * Math.sin(Math.PI * (0.5 + 0.5 * u));
    const blend = smoothstep(0, 0.5, u);
    return { visible: true, length: plan.length, angle: swing * blend };
  }
  if (t <= last) {
    const i = Math.max(0, lastIndexAtOrBefore(hits, t));
    const t0 = hits[i];
    const t1 = i + 1 < hits.length ? hits[i + 1] : t0 + period;
    const u = (t - t0) / (t1 - t0);
    return { visible: true, length: plan.length, angle: hitAngle - amplitude * Math.sin(Math.PI * u) };
  }
  if (t < plan.raiseStart) {
    // 最後の打撃の後は大きく振れて静かに止まる
    const u = (t - last) / (plan.raiseStart - last);
    const swing = hitAngle - amplitude * Math.sin(Math.PI * Math.min(0.5, u));
    return { visible: true, length: plan.length, angle: swing * (1 - smoothstep(0.35, 1, u)) };
  }
  return {
    visible: true,
    length: plan.length - (plan.length - short) * smoothstep(plan.raiseStart, plan.raiseEnd, t),
    angle: 0,
  };
}

export function pendulumBob(plan: PendulumPlan, state: PendulumState, out: Vec3): Vec3 {
  out.x = plan.pivot.x + plan.dir.x * Math.sin(state.angle) * state.length;
  out.y = plan.pivot.y - Math.cos(state.angle) * state.length;
  out.z = plan.pivot.z + plan.dir.z * Math.sin(state.angle) * state.length;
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
 * 各小節で鳴った音どうしを結ぶ線。曲が進むにつれて塔の内側に糸が張られ、
 * 終止和音のあと、上から見ると楽曲全体の和声が一枚の模様として現れる。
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
  marbles: MarblePath[];
  pendulum: PendulumPlan | null;
  lattice: LatticeSegment[];
  /** ランタンからビー玉が出る時刻 (光の演出) */
  emissions: number[];
}

export function buildChoreography(notes: readonly NoteEvent[]): Choreography {
  const lastNoteTime = notes.reduce((m, n) => Math.max(m, n.time), 0);
  const byPerformer = new Map<Performer, NoteEvent[]>();
  for (const n of notes) {
    const p = performerOf(n);
    const list = byPerformer.get(p) ?? [];
    list.push(n);
    byPerformer.set(p, list);
  }
  const marbles: MarblePath[] = [];
  for (const kind of MARBLE_KINDS) {
    const hits = byPerformer.get(kind);
    if (hits && hits.length) marbles.push(buildPath(kind, hits, lastNoteTime));
  }
  const emissions = marbles.flatMap((m) => m.appearTimes).sort((a, b) => a - b);
  return {
    marbles,
    pendulum: planPendulum(byPerformer.get('pendulum') ?? []),
    lattice: buildLattice(notes),
    emissions,
  };
}

/** バー上面の高さ (テスト用) */
export function barTopY(midi: number): number {
  return barY(midi) + BAR_THICKNESS / 2;
}
