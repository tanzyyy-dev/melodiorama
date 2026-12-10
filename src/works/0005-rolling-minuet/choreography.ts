import { Vector3 } from 'three';
import { createIntegralTable, smoothstep } from '../../core/math';
import type { NoteEvent } from '../../core/timeline/types';
import { BALL_R, flightPosition, flightVelocity, G, reflect } from './physics';
import type { Rail } from './rail';
import {
  BASS_DROP_TIME,
  BOWL_ACCEL,
  BOWL_DIR,
  BOWL_SLOPE,
  BOWL_Y0,
  BOWL_BALL_DY,
  CHUTE_END_R,
  E_BASS,
  HOLE_R,
  LIFT_BOTTOM_Y,
  LIFT_EXIT_ANGLE,
  LIFT_LANE_R,
  LIFT_PITCH,
  LIFT_RATE,
  LIFT_SPAN,
  OVERFLOW_ANGLE,
  bassContact,
  bassNormal,
  bowlY,
  onBowl,
  type Layout,
  type Run,
  type Station,
} from './layout';
import { VOICE_BASS } from './score';

/**
 * 振り付け: 装置の中のすべての鉄球の一生を、音楽時刻の関数として事前に計算する。
 *
 * 鉄球は閉じた循環をする。
 *   1. 弾倉 (旋律のコースの門の上、低音の管の下部) で待ち、時刻が来ると爪が開いて落ちる。
 *   2a. 旋律: 4 小節のコースを音板から音板へ跳ね、U ターンのレールを転がり、回収樋の仕掛けを抜けて漏斗へ。
 *   2b. 低音: 0.3 m 落ちてバーを打ち、外へ跳ねて漏斗に落ちる。
 *   3. 漏斗 (フェルト張り) の勾配を中心へ転がり、穴から台座の中の溜めに入る。
 *   4. 中心の柱の中のねじが 1 回転ごとに 1 個ずつすくい上げ、頂上まで運ぶ (唯一の上昇。電動機で回す)。
 *   5. 頂上から分配レールを転がり、外の輪で旋律の弾倉、内の輪で低音の管の口の上を順に通る。
 *      弾倉に空きのある口では蓋が開き、球は管を落ちて弾倉の一番上に載る。
 *      どこにも入らなかった球は、溢れ管から漏斗へ戻る。
 *
 * 発音時刻 (楽譜) だけが固定された入力で、そこから時刻順の離散イベントとして各球の区間を決める。
 */

/** 作品の開始時刻 (最初の音の前に、リフトが回り始める前奏がある) */
export const START_TIME = -4.5;
export const T_BEGIN = START_TIME - 1;
/** 口の蓋が球の到着より前に開く時間 */
export const FLAP_LEAD = 0.08;
/** 爪が開いてから、上の球が 1 段下がり始めるまで / 下がりきるまで */
export const ESC_DELAY = 0.12;
export const SHIFT_TIME = Math.sqrt((2 * 0.025) / G);
/** 溜めの穴に落ちてから、ねじの入口に転がり着くまで */
export const SUMP_TIME = 0.5;
const SUMP_INITIAL = 24;

export type BallSeg =
  | { k: 'rest'; t0: number; t1: number; p: Vector3 }
  | { k: 'fall'; t0: number; t1: number; p: Vector3; v: Vector3 }
  | { k: 'rail'; t0: number; t1: number; rail: Rail }
  | { k: 'line'; t0: number; t1: number; p: Vector3; d: Vector3; v: number; a: number }
  | { k: 'lift'; t0: number; t1: number; j: number }
  | { k: 'hidden'; t0: number; t1: number };

export interface Track {
  id: number;
  segs: BallSeg[];
}

/** 1 回の打音 (音と、音板・バーの振動の描画に使う) */
export interface Strike {
  time: number;
  midi: number;
  velocity: number;
  /** 'melody' はコースの番号と音板の番号、'bass' は MIDI 番号 */
  kind: 'melody' | 'bass';
  course: number;
  bar: number;
  /** 当たる瞬間の球の速さ (音量の目安) */
  speed: number;
  pan: number;
}

export interface Choreography {
  tracks: Track[];
  strikes: Strike[];
  /** 演奏順のフレーズごとの鉄球 */
  runTracks: Track[];
  releases: Map<Station, number[]>;
  refills: Map<Station, number[]>;
  violations: string[];
  machine: (t: number) => number;
  machineRate: (t: number) => number;
  /** ねじの累積回転数 */
  phase: (t: number) => number;
  endTime: number;
}

/* ---------------- 区間の評価 ---------------- */

const liftLane = new Vector3(Math.cos(LIFT_EXIT_ANGLE) * LIFT_LANE_R, 0, Math.sin(LIFT_EXIT_ANGLE) * LIFT_LANE_R);

export function findSeg(track: Track, t: number): BallSeg {
  const segs = track.segs;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  return segs[lo];
}

/** 時刻 t の鉄球の位置。溜めの中 (台座の内部) にあって見えないときは false */
export function ballPosition(ch: Pick<Choreography, 'phase'>, track: Track, t: number, out: Vector3): boolean {
  const s = findSeg(track, t);
  const tau = Math.max(0, Math.min(t, s.t1) - s.t0);
  switch (s.k) {
    case 'rest':
      out.copy(s.p);
      return true;
    case 'fall':
      flightPosition(s.p, s.v, tau, out);
      return true;
    case 'rail':
      s.rail.positionAt(tau, out);
      return true;
    case 'line': {
      const d = s.v * tau + 0.5 * s.a * tau * tau;
      out.copy(s.p).addScaledVector(s.d, d);
      return true;
    }
    case 'lift':
      out.set(liftLane.x, LIFT_BOTTOM_Y + LIFT_PITCH * (ch.phase(Math.min(t, s.t1)) - s.j), liftLane.z);
      return true;
    case 'hidden':
      return false;
  }
}

/* ---------------- 部分の軌道 ---------------- */

/** 等加速度 a・初速 v で距離 s を進む時間 */
function timeToCover(s: number, v: number, a: number): number {
  if (a < 1e-12) return s / v;
  return (-v + Math.sqrt(v * v + 2 * a * s)) / a;
}

/** 放物線が漏斗の面 (球の中心の高さ) に届くまでの時間 */
function timeToBowl(p: Vector3, v: Vector3): number {
  let hi = 3;
  const f = (tau: number) => {
    const q = flightPosition(p, v, tau);
    return q.y - (bowlY(Math.hypot(q.x, q.z)) + BOWL_BALL_DY);
  };
  // 上昇してから落ちる: 頂点のあとで符号が変わる点を探す
  const apex = Math.max(0, v.y / G);
  let lo = f(apex) < 0 ? 0 : apex;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** 漏斗の上を中心へ転がり、穴に落ちて見えなくなるまで。消える時刻を返す */
function rollToHole(segs: BallSeg[], a: number, r0: number, t0: number, v0: number): number {
  const d = new Vector3(-Math.cos(a) * BOWL_DIR.inward, -BOWL_DIR.down, -Math.sin(a) * BOWL_DIR.inward);
  const p = onBowl(a, r0);
  const L = (r0 - HOLE_R) / BOWL_DIR.inward;
  const tau = timeToCover(L, v0, BOWL_ACCEL);
  segs.push({ k: 'line', t0, t1: t0 + tau, p, d, v: v0, a: BOWL_ACCEL });
  const sp = v0 + BOWL_ACCEL * tau;
  const edge = p.clone().addScaledVector(d, L);
  const vel = d.clone().multiplyScalar(sp);
  // 穴の縁から落ち、球全体が漏斗の縁より下に隠れるまで (中心の柱には届かない)
  const dy = edge.y - (BOWL_Y0 - BALL_R);
  const tau2 = (vel.y + Math.sqrt(vel.y * vel.y + 2 * G * dy)) / G;
  const t1 = t0 + tau;
  segs.push({ k: 'fall', t0: t1, t1: t1 + tau2, p: edge, v: vel });
  segs.push({ k: 'hidden', t0: t1 + tau2, t1: Infinity });
  return t1 + tau2;
}

/** 低音: 爪が開いてから、バーを打ち、漏斗を転がって溜めに消えるまで */
function bassPath(note: NoteEvent, gate: Vector3, segs: BallSeg[]): { hideAt: number; speed: number } {
  const release = note.time - BASS_DROP_TIME;
  segs.push({ k: 'fall', t0: release, t1: note.time, p: gate.clone(), v: new Vector3() });
  const vIn = new Vector3(0, -G * BASS_DROP_TIME, 0);
  const vOut = reflect(vIn, bassNormal(note.midi), E_BASS);
  const p = bassContact(note.midi);
  const tf = timeToBowl(p, vOut);
  segs.push({ k: 'fall', t0: note.time, t1: note.time + tf, p, v: vOut });
  const landed = flightPosition(p, vOut, tf);
  const a = Math.atan2(landed.z, landed.x);
  // フェルトに落ちて止まり、そこから転がる
  const hideAt = rollToHole(segs, a, Math.hypot(landed.x, landed.z), note.time + tf, 0);
  return { hideAt, speed: vIn.length() };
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

/** 左右の定位: 装置の中での方角から (控えめに) */
function panOf(p: Vector3): number {
  return Math.max(-0.6, Math.min(0.6, p.x / 2.5));
}

export function buildChoreography(notes: readonly NoteEvent[], layout: Layout): Choreography {
  const last = notes[notes.length - 1].time;
  const lastRun = layout.runs[layout.runs.length - 1];
  const tEnd = last + 16;
  const machineRate = (t: number) => smoothstep(-4, -2.5, t) * (1 - smoothstep(last + 6, last + 10, t));
  const machine = createIntegralTable(T_BEGIN, tEnd, machineRate, 0.01);
  const phase = (t: number) => LIFT_RATE * machine(t);
  const phaseMax = phase(tEnd);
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
  const newTrack = (first: BallSeg): Track => {
    const tr = { id: tracks.length, segs: [first] };
    tracks.push(tr);
    return tr;
  };
  const close = (tr: Track, t: number) => {
    tr.segs[tr.segs.length - 1].t1 = t;
  };

  const violations: string[] = [];
  const strikes: Strike[] = [];
  const runTracks: Track[] = [];
  const releases = new Map<Station, number[]>();
  const refills = new Map<Station, number[]>();
  const landings = new Map<Station, number[]>();
  const assigned = new Map<Station, number>();
  const mags = new Map<Station, MagEntry[]>();
  const melodyStation = new Map<number, Station>();
  const bassStation = new Map<number, Station>();
  for (const st of layout.stations) {
    releases.set(st, []);
    refills.set(st, []);
    landings.set(st, []);
    assigned.set(st, 0);
    const mag: MagEntry[] = [];
    for (let i = 0; i < st.capacity; i++) {
      const track = newTrack({ k: 'rest', t0: T_BEGIN, t1: Infinity, p: st.gate.clone().add(new Vector3(0, 2 * 0.0125 * i, 0)) });
      mag.push({ track, landT: -Infinity, idx: i });
    }
    mags.set(st, mag);
    (st.kind === 'melody' ? melodyStation : bassStation).set(st.key, st);
  }

  // 爪が開く時刻
  interface Release {
    t: number;
    st: Station;
    run?: Run;
    note?: NoteEvent;
  }
  const rel: Release[] = [];
  for (const run of layout.runs) rel.push({ t: run.t0 + run.course.releaseTime, st: melodyStation.get(run.course.index)!, run });
  for (const n of notes) if (n.voice === VOICE_BASS) rel.push({ t: n.time - BASS_DROP_TIME, st: bassStation.get(n.midi)!, note: n });
  rel.sort((a, b) => a.t - b.t);
  for (const r of rel) releases.get(r.st)!.push(r.t);

  const slotIndexAt = (st: Station, t: number) =>
    st.capacity + countBefore(landings.get(st)!, t) - countAtOrBefore(releases.get(st)!.map((r) => r + ESC_DELAY), t);
  const shifting = (st: Station, t: number) => releases.get(st)!.some((r) => t > r + ESC_DELAY - 0.01 && t < r + ESC_DELAY + SHIFT_TIME + 0.01);

  const q = new EventQueue();
  const sump: { track: Track; avail: number }[] = [];
  const dist = layout.dist;
  const byInlet = [...layout.stations].sort((a, b) => a.inlet - b.inlet);

  const toSump = (track: Track, hideAt: number) => q.push(hideAt + SUMP_TIME, () => sump.push({ track, avail: hideAt + SUMP_TIME }));

  const onTop = (track: Track, t: number) => {
    for (const st of byInlet) {
      const tk = t + dist.time[st.inlet];
      const pending = countAtOrBefore(releases.get(st)!, tk - FLAP_LEAD) - assigned.get(st)!;
      if (pending <= 0) continue;
      const top = dist.points[st.inlet];
      let idx = slotIndexAt(st, tk);
      let tL = tk;
      for (let it = 0; it < 8; it++) {
        const h = top.y - (st.gate.y + 2 * 0.0125 * idx);
        tL = tk + Math.sqrt((2 * Math.max(0, h)) / G);
        const idx2 = slotIndexAt(st, tL);
        if (idx2 === idx) break;
        idx = idx2;
      }
      if (shifting(st, tL) || idx >= st.capacity) continue;
      track.segs.push({ k: 'rail', t0: t, t1: tk, rail: dist });
      track.segs.push({ k: 'fall', t0: tk, t1: tL, p: new Vector3(st.gate.x, top.y, st.gate.z), v: new Vector3() });
      track.segs.push({ k: 'rest', t0: tL, t1: Infinity, p: st.gate.clone().add(new Vector3(0, 2 * 0.0125 * idx, 0)) });
      landings.get(st)!.push(tL);
      landings.get(st)!.sort((a, b) => a - b);
      assigned.set(st, assigned.get(st)! + 1);
      refills.get(st)!.push(tk);
      mags.get(st)!.push({ track, landT: tL, idx });
      return;
    }
    // どこにも入らなかった: 溢れ管を落ちて漏斗へ
    const te = t + dist.duration;
    track.segs.push({ k: 'rail', t0: t, t1: te, rail: dist });
    const pe = layout.overflowTop;
    const r = Math.hypot(pe.x, pe.z);
    const yb = bowlY(r) + BOWL_BALL_DY;
    const tf = Math.sqrt((2 * (pe.y - yb)) / G);
    track.segs.push({ k: 'fall', t0: te, t1: te + tf, p: pe.clone(), v: new Vector3() });
    toSump(track, rollToHole(track.segs, OVERFLOW_ANGLE, r, te + tf, 0));
  };

  // 初期状態: ねじは球で満ちている
  for (let j = 0; j > -LIFT_SPAN; j--) {
    const tTop = phaseInv(j + LIFT_SPAN);
    const track = newTrack({ k: 'lift', t0: T_BEGIN, t1: tTop, j });
    if (Number.isFinite(tTop)) q.push(tTop, () => onTop(track, tTop));
  }
  for (let i = 0; i < SUMP_INITIAL; i++) sump.push({ track: newTrack({ k: 'hidden', t0: T_BEGIN, t1: Infinity }), avail: T_BEGIN });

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

  for (const r of rel) {
    q.push(r.t, () => {
      const st = r.st;
      const mag = mags.get(st)!;
      mag.sort((a, b) => a.idx - b.idx);
      const front = mag.shift();
      if (!front) {
        violations.push(`magazine ${st.kind} ${st.key} empty at ${r.t.toFixed(3)}`);
        return;
      }
      if (front.landT > r.t || front.idx !== 0) violations.push(`magazine ${st.kind} ${st.key} not ready at ${r.t.toFixed(3)}`);
      close(front.track, r.t);
      const segs = front.track.segs;
      if (r.run) {
        const run = r.run;
        const c = run.course;
        runTracks[run.phrase] = front.track;
        for (const s of c.segs) {
          const t0 = run.t0 + s.t0;
          const t1 = run.t0 + s.t1;
          if (s.kind === 'rail') segs.push({ k: 'rail', t0, t1, rail: s.rail });
          else segs.push({ k: 'fall', t0, t1, p: s.p0.clone(), v: s.v0.clone() });
        }
        c.hits.forEach((h, i) => {
          strikes.push({
            time: run.t0 + h.time,
            midi: h.midi,
            velocity: run.notes[i].velocity,
            kind: 'melody',
            course: c.index,
            bar: i,
            speed: h.vIn.length(),
            pan: panOf(h.pos),
          });
        });
        const lastRail = c.rails[c.rails.length - 1].rail;
        const end = lastRail.points[lastRail.points.length - 1];
        const a = Math.atan2(end.z, end.x);
        const v0 = lastRail.speed[lastRail.speed.length - 1];
        // 回収樋の終わりは漏斗の面に沿っているので、そのまま転がり続ける
        toSump(front.track, rollToHole(segs, a, CHUTE_END_R, run.t0 + c.endTime, v0));
      } else {
        const n = r.note!;
        const { hideAt, speed } = bassPath(n, st.gate, segs);
        strikes.push({ time: n.time, midi: n.midi, velocity: n.velocity, kind: 'bass', course: -1, bar: n.midi, speed, pan: panOf(st.gate) });
        toSump(front.track, hideAt);
      }
      // 爪が閉じたあとで、残りの球が 1 段下がる
      const s = r.t + ESC_DELAY;
      q.push(s, () => {
        for (const e of mags.get(st)!) {
          if (e.landT > s) continue;
          if (e.idx < 1) {
            violations.push(`magazine ${st.kind} ${st.key} shift underflow at ${s.toFixed(3)}`);
            continue;
          }
          close(e.track, s);
          const p = st.gate.clone().add(new Vector3(0, 2 * 0.0125 * e.idx, 0));
          e.track.segs.push({ k: 'fall', t0: s, t1: s + SHIFT_TIME, p, v: new Vector3() });
          e.idx--;
          e.track.segs.push({ k: 'rest', t0: s + SHIFT_TIME, t1: Infinity, p: st.gate.clone().add(new Vector3(0, 2 * 0.0125 * e.idx, 0)) });
        }
      });
    });
  }

  for (let fn = q.pop(); fn; fn = q.pop()) fn();

  strikes.sort((a, b) => a.time - b.time || a.midi - b.midi);
  void flightVelocity;
  void BOWL_SLOPE;
  return {
    tracks,
    strikes,
    runTracks,
    releases,
    refills,
    violations,
    machine,
    machineRate,
    phase,
    endTime: lastRun.t0 + lastRun.course.endTime + 8,
  };
}
