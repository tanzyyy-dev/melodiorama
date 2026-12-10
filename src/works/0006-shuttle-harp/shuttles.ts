import { LOWEST_MIDI, RAIL_LEFT_X, SHUTTLE_COUNT, STRING_PITCH, railReach, stringX } from './harp';
import type { HarpNote } from './score';

/**
 * ピック台車 (シャトル) の割り当てと動き。
 *
 * 台車はレールの上を x 方向に走り、先端に革のピックをつけた差し棒を z 方向に出し入れする。
 *  ・ピックを出したまま走ると途中の弦を全部はじいてしまうので、走るときは必ず引っ込める
 *  ・はじくときは、弦と弦の間 (すき間の中央) でピックを弦の平面まで差し込み、隣のすき間まで
 *    横に払う。ピックは途中で弦を引っかけて少し押し、releaseOffset() だけ押したところで弦が
 *    外れて鳴る (この瞬間が発音時刻)。払い終えたら引っ込める
 *  ・払い終えたすき間が、次にはじく弦の隣ならピックを出したまま払い返す (同じ弦の連打 = トレモロ、
 *    隣の弦へ = 半音階の音階)
 * 動きはすべて「止まった状態から止まった状態へ」の 5 次の滑らかな補間 (加速度も連続)。
 *
 * どの台車がどの音をはじくかは、楽譜全体を見て決める (ビーム探索)。
 * 台車の加速度・速さの上限と、ピックの出し入れの時間を守れる割り当てのうち、走る距離が短いもの。
 */
export const SWEEP_TIME = 0.06;
export const INSERT_TIME = 0.035;
/**
 * 弦が外れるまでにピックが押す量 (m): 強くはじく音ほど深く押す (弦の振れ幅 = 音の大きさ)。
 * 最大でも、すき間の中央まで (弦の間隔の半分) より手前で外れる
 */
export function releaseOffset(velocity: number): number {
  return 0.0028 + 0.003 * velocity;
}
export const MAX_ACCEL = 30;
export const MAX_SPEED = 1.6;
/** これより長く待つときは、ピックを差したままにせず一度引っ込める */
export const STAY_INSERTED_MAX = 0.5;
/** 待機位置 (最低音の弦より左、駆動プーリーの手前) */
export const HOME_X = RAIL_LEFT_X + 0.024;

/** 5 次の滑らかな補間 (両端で速度・加速度 0) */
export function smoother(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/** 払い始めから弦が外れるまでの時間 (払いの時間 SWEEP_TIME のうち) */
export function sweepLead(velocity: number): number {
  const target = 0.5 + releaseOffset(velocity) / STRING_PITCH;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (smoother(mid) < target) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * SWEEP_TIME;
}

/** 距離 D を止まった状態から止まった状態へ走るのに必要な最短時間 */
export function minTravelTime(d: number): number {
  if (d <= 1e-9) return 0;
  return Math.max(Math.sqrt((5.7735 * d) / MAX_ACCEL), (1.875 * d) / MAX_SPEED);
}

/** すき間 g の x (すき間 g は弦 g−1 と弦 g の間。弦の番号は最低音から 0, 1, …) */
export function gapX(g: number): number {
  return (g - 0.5) * STRING_PITCH;
}

export interface Pluck {
  readonly noteId: number;
  readonly time: number;
  readonly midi: number;
  readonly shuttle: number;
  /** 払う向き (+1: 高音へ、−1: 低音へ) */
  readonly dir: number;
  readonly velocity: number;
  /** 払い始める時刻 */
  readonly sweepStart: number;
}

/** 動きの区間: [t0, t1] で x と差し込み量 q (0: 引っ込めた、1: 弦の平面まで差した) を補間する */
export interface Segment {
  readonly t0: number;
  readonly t1: number;
  readonly x0: number;
  readonly x1: number;
  readonly q0: number;
  readonly q1: number;
}

export interface ShuttlePlan {
  readonly plucks: readonly Pluck[];
  /** 台車ごとの動きの区間 (時刻順、重ならない) */
  readonly segments: readonly (readonly Segment[])[];
  /** 区間の開始時刻 (二分探索用) */
  readonly starts: readonly Float64Array[];
}

interface Choice {
  need: number;
  dist: number;
  dir: number;
  stay: boolean;
}

/** 払い終えたすき間 (または待機位置) から、弦 i をはじきに行くときの段取り */
function approach(fromGap: number | null, fromX: number, i: number): Choice {
  if (fromGap !== null && (fromGap === i || fromGap === i + 1)) {
    return { need: 0, dist: 0, dir: fromGap === i ? 1 : -1, stay: true };
  }
  const xi = stringX(i + LOWEST_MIDI);
  const dir = xi > fromX ? 1 : -1;
  const startX = gapX(dir > 0 ? i : i + 1);
  const dist = Math.abs(startX - fromX);
  return { need: 2 * INSERT_TIME + minTravelTime(dist), dist, dir, stay: false };
}

interface Node {
  cost: number;
  /** 台車ごとに [払い終えた時刻, すき間の番号 (待機中は NaN), 最後の向き] */
  state: Float64Array;
  parent: Node | null;
  shuttle: number;
  dir: number;
}

const BEAM_WIDTH = 192;

/** 音符を台車に割り当てる */
export function assignShuttles(notes: readonly HarpNote[]): Pluck[] {
  const K = SHUTTLE_COUNT;
  const reach = Array.from({ length: K }, (_, k) => railReach(k));
  const order = [...notes].sort((a, b) => a.time - b.time || b.midi - a.midi);
  const init = new Float64Array(K * 3);
  for (let k = 0; k < K; k++) {
    init[k * 3] = -Infinity;
    init[k * 3 + 1] = NaN;
    init[k * 3 + 2] = 1;
  }
  let beam: Node[] = [{ cost: 0, state: init, parent: null, shuttle: -1, dir: 0 }];
  interface Cand {
    cost: number;
    node: Node;
    k: number;
    dir: number;
    gap: number;
  }
  const codes: number[] = new Array<number>(K);
  for (const n of order) {
    const i = n.midi - LOWEST_MIDI;
    const ts = n.time - sweepLead(n.velocity);
    const cands: Cand[] = [];
    for (const node of beam) {
      for (let k = 0; k < K; k++) {
        if (n.midi > reach[k]) continue;
        const tFree = node.state[k * 3];
        const g = node.state[k * 3 + 1];
        const fromGap = Number.isNaN(g) ? null : g;
        const fromX = fromGap === null ? HOME_X : gapX(fromGap);
        const c = approach(fromGap, fromX, i);
        const slack = tFree === -Infinity ? 10 : ts - tFree - c.need;
        if (slack < 0) continue;
        const cost = node.cost + c.dist + 0.05 * Math.max(0, (0.08 - slack) / 0.08);
        cands.push({ cost, node, k, dir: c.dir, gap: c.dir > 0 ? i + 1 : i });
      }
    }
    if (cands.length === 0) throw new Error(`No shuttle can reach note ${n.id} (midi ${n.midi}) at ${n.time.toFixed(3)}s`);
    cands.sort((a, b) => a.cost - b.cost);
    const seen = new Set<string>();
    const nextBeam: Node[] = [];
    for (const c of cands) {
      // 同じ配置 (台車ごとのすき間と向き) の候補は、最もよいものだけ残す
      const st = c.node.state;
      for (let k = 0; k < K; k++) {
        const g = k === c.k ? c.gap : st[k * 3 + 1];
        const d = k === c.k ? c.dir : st[k * 3 + 2];
        codes[k] = ((Number.isNaN(g) ? 0 : g + 1) << 1) | (d > 0 ? 1 : 0);
      }
      const sig = String.fromCharCode(...codes);
      if (seen.has(sig)) continue;
      seen.add(sig);
      const state = st.slice();
      state[c.k * 3] = ts + SWEEP_TIME;
      state[c.k * 3 + 1] = c.gap;
      state[c.k * 3 + 2] = c.dir;
      nextBeam.push({ cost: c.cost, state, parent: c.node, shuttle: c.k, dir: c.dir });
      if (nextBeam.length >= BEAM_WIDTH) break;
    }
    beam = nextBeam;
  }
  const picks: { shuttle: number; dir: number }[] = [];
  for (let node: Node | null = beam[0]; node && node.parent; node = node.parent) picks.push({ shuttle: node.shuttle, dir: node.dir });
  picks.reverse();
  return order.map((n, j) => ({
    noteId: n.id,
    time: n.time,
    midi: n.midi,
    shuttle: picks[j].shuttle,
    dir: picks[j].dir,
    velocity: n.velocity,
    sweepStart: n.time - sweepLead(n.velocity),
  }));
}

/**
 * 割り当てから、台車ごとの動きの区間を作る。
 * @param startTime 台車が待機位置から動き出してよい最も早い時刻
 * @param homeTime 演奏が終わって待機位置へ帰り始める時刻
 */
export function planShuttles(notes: readonly HarpNote[], startTime: number, homeTime: number): ShuttlePlan {
  const plucks = assignShuttles(notes);
  const segments: Segment[][] = [];
  for (let k = 0; k < SHUTTLE_COUNT; k++) {
    const mine = plucks.filter((p) => p.shuttle === k);
    const segs: Segment[] = [];
    let x = HOME_X;
    let gap: number | null = null;
    let tEnd = startTime;
    const push = (t0: number, t1: number, x0: number, x1: number, q0: number, q1: number) => {
      if (t1 - t0 > 1e-9) segs.push({ t0, t1, x0, x1, q0, q1 });
    };
    for (const p of mine) {
      const i = p.midi - LOWEST_MIDI;
      const ts = p.sweepStart;
      const c = approach(gap, x, i);
      if (c.dir !== p.dir) throw new Error('Inconsistent sweep direction');
      const startX = gapX(p.dir > 0 ? i : i + 1);
      const endX = gapX(p.dir > 0 ? i + 1 : i);
      if (c.stay && ts - tEnd <= STAY_INSERTED_MAX) {
        // ピックを差したまま、すき間で待つ
      } else if (c.stay) {
        push(tEnd, tEnd + INSERT_TIME, x, x, 1, 0);
        push(ts - INSERT_TIME, ts, x, x, 0, 1);
      } else {
        const first = gap === null;
        const avail = ts - tEnd - (first ? INSERT_TIME : 2 * INSERT_TIME);
        const tmin = minTravelTime(c.dist);
        let travel = first ? Math.max(1.5 * tmin, 0.6) : Math.min(avail, Math.max(1.5 * tmin, 0.12));
        let t0: number;
        if (!first) {
          push(tEnd, tEnd + INSERT_TIME, x, x, 1, 0);
          t0 = tEnd + INSERT_TIME;
        } else {
          // 最初の 1 音へは、待機位置から台車ごとに少しずつずらして出発する
          t0 = Math.max(startTime, ts - INSERT_TIME - travel - 0.15 * k - 0.2);
          travel = Math.min(travel, ts - INSERT_TIME - t0);
          if (travel < tmin) throw new Error(`Shuttle ${k} cannot leave home in time`);
        }
        push(t0, t0 + travel, x, startX, 0, 0);
        push(ts - INSERT_TIME, ts, startX, startX, 0, 1);
      }
      push(ts, ts + SWEEP_TIME, startX, endX, 1, 1);
      x = endX;
      gap = p.dir > 0 ? i + 1 : i;
      tEnd = ts + SWEEP_TIME;
    }
    // 演奏が終わったら引っ込めて待機位置へ帰る
    if (gap !== null) {
      const tHome = Math.max(tEnd + 0.2, homeTime + 0.18 * k);
      push(tHome, tHome + INSERT_TIME, x, x, 1, 0);
      push(tHome + INSERT_TIME, tHome + INSERT_TIME + Math.max(1.2, 1.5 * minTravelTime(Math.abs(x - HOME_X))), x, HOME_X, 0, 0);
    }
    for (let j = 1; j < segs.length; j++) {
      if (segs[j].t0 < segs[j - 1].t1 - 1e-9) throw new Error(`Shuttle ${k}: overlapping motion at ${segs[j].t0}`);
    }
    segments.push(segs);
  }
  return { plucks, segments, starts: segments.map((s) => Float64Array.from(s, (g) => g.t0)) };
}

export interface ShuttlePose {
  /** 台車 (ピックの先) の x */
  x: number;
  /** ピックの差し込み量 0..1 */
  q: number;
}

/** 音楽時刻 t の台車 k の位置 */
export function shuttlePose(plan: ShuttlePlan, k: number, t: number, out: ShuttlePose): ShuttlePose {
  const segs = plan.segments[k];
  const starts = plan.starts[k];
  let lo = 0;
  let hi = starts.length - 1;
  let j = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t) {
      j = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (j < 0) {
    out.x = segs.length ? segs[0].x0 : HOME_X;
    out.q = segs.length ? segs[0].q0 : 0;
    return out;
  }
  const s = segs[j];
  const u = smoother((t - s.t0) / (s.t1 - s.t0));
  out.x = s.x0 + (s.x1 - s.x0) * u;
  out.q = s.q0 + (s.q1 - s.q0) * u;
  return out;
}
