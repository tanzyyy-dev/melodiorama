import { Vector3 } from 'three';
import { clamp, smoothstep } from '../../core/math';
import type { NoteEvent } from '../../core/timeline/types';
import { COLUMN_R, FINIAL_R, FINIAL_Y, LOWEST_MIDI, TIER_PLATE_T, TIER_Y, plateRadius, profileRadius, type Glass, type Layout } from './layout';
import { VOICE_MELODY } from './score';

/**
 * 振り付け: 楽譜の発音時刻だけを入力に、光の妖精の動きとグラスの響きを音楽時刻 t の関数として決める。
 *
 *   ・音はグラスの縁をこすって鳴らす。こすっている間だけ鳴り続け、離すと自然に減衰する。
 *   ・妖精は発音時刻ちょうどにグラスの縁に降り立ち、音価のあいだ縁を回りながらこする。
 *   ・旋律は金色の妖精たち、伴奏 (内声と低音) は青白い妖精たちが受け持つ。
 *   ・手の空いた妖精は、中央の柱の頂上の水晶玉のまわりを漂って待つ。
 */

/** 再生開始時の音楽時刻 (妖精が目覚める前奏) */
export const START_TIME = -5;
/** 妖精が目覚める時間帯 */
export const WAKE_FROM = -4.6;
export const WAKE_TO = -2.4;
/** 住みか (水晶玉のまわりの輪) */
export const HOME_Y = FINIAL_Y + 0.13;
export const HOME_R = 0.42;
export const SLEEP_R = 0.14;
export const HOME_OMEGA = 0.32;

/** 縁をこする速さ (縁に沿った速さ、単位/秒)。指でこするときと同じく、どのグラスでもほぼ同じ速さ */
export const RIM_SPEED = 0.55;
/** 妖精の中心は縁の真上、これだけ上にある */
export const ON_RIM_LIFT = 0.03;
/** 同じグラスを続けてこするとき、前の響きを止める時定数 (新しくこすり始めた振動に置き換わる) */
export const CUT_TC = 0.05;
/** 飛ぶ道筋が中央の柱にこれより近づくときは、外側へ回り込む */
export const AVOID_R = 0.45;
/** 減衰の時定数の 4 倍 (-35 dB) まで響いたら、残りの余韻はこの時定数で止める (発音数を抑える) */
export const TAIL_TAUS = 4;
export const TAIL_TC = 0.25;

export const POOL_MELODY = 0;
export const POOL_ACCOMP = 1;

/** 0 (最低音) .. 1 (最高音) */
export function registerOf(midi: number): number {
  return clamp((midi - LOWEST_MIDI) / 48, 0, 1);
}

/** こすり始めの立ち上がりの時定数 (大きな鉢ほどゆっくり鳴り出す) */
export function attackOf(midi: number): number {
  return 0.04 + 0.11 * (1 - registerOf(midi));
}

/** こするのをやめたあとの減衰の時定数 (大きな鉢ほど長く響く) */
export function decayOf(midi: number): number {
  return 0.6 + 2.0 * (1 - registerOf(midi));
}

/** 飛ぶ時間 (距離から決める) */
export function flightTime(distance: number): number {
  return clamp(0.32 + distance / 3.0, 0.4, 1.4);
}

/** 1 回のこすり (同じグラスで重なる音はひとつにまとめる) */
export interface Rub {
  readonly index: number;
  readonly glass: Glass;
  readonly start: number;
  readonly end: number;
  readonly velocity: number;
  readonly notes: readonly NoteEvent[];
  readonly pool: number;
  /** 縁の上の、こすり始めの角度 */
  angle0: number;
  /** 角速度 (rad/s, 反時計回り) */
  readonly omega: number;
  /** 同じグラスの次のこすり */
  next: Rub | null;
  fairy: number;
}

type Seg =
  | { kind: 'home'; t0: number; t1: number }
  | { kind: 'rub'; t0: number; t1: number; rub: Rub }
  | { kind: 'hover'; t0: number; t1: number; at: Vector3 }
  | { kind: 'fly'; t0: number; t1: number; p: [Vector3, Vector3, Vector3, Vector3] };

export interface Fairy {
  readonly index: number;
  readonly pool: number;
  /** 同じ組の中での番号 */
  readonly rank: number;
  readonly segs: Seg[];
  readonly rubs: Rub[];
}

export interface Choreography {
  readonly layout: Layout;
  readonly rubs: readonly Rub[];
  /** グラスごとのこすり (時刻順) */
  readonly rubsByGlass: readonly (readonly Rub[])[];
  readonly fairies: readonly Fairy[];
  /** 最後のこすりの終わり */
  readonly lastEnd: number;
  /** 全員が住みかに帰り着く時刻 */
  readonly allHome: number;
  fairyPosition(f: Fairy, t: number, out?: Vector3): Vector3;
  /** 妖精の明るさ (目覚めていれば 0.35、こすっている間はグラスの響きのぶん明るい) */
  fairyGlow(f: Fairy, t: number): number;
  /** 妖精がこすっているこすり (なければ null) */
  fairyRub(f: Fairy, t: number): Rub | null;
  /** グラスの響きの大きさ (音の包絡線と同じ式) */
  glassLevel(glass: number, t: number): number;
  /** グラスを今こすっている位置の角度 (こすっていなければ最後にこすった位置) */
  glassAngle(glass: number, t: number): number;
}

/** こすりの響きの大きさ。音 (instrument.ts) と同じ包絡線 */
export function rubLevel(rub: Rub, t: number): number {
  if (t < rub.start) return 0;
  const midi = rub.glass.midi;
  const a = attackOf(midi);
  const held = Math.min(t, rub.end) - rub.start;
  let level = rub.velocity * (1 - Math.exp(-held / a));
  if (t > rub.end) level *= Math.exp(-(t - rub.end) / decayOf(midi));
  const tail = rub.end + TAIL_TAUS * decayOf(midi);
  if (t > tail) level *= Math.exp(-(t - tail) / TAIL_TC);
  const n = rub.next;
  if (n && t > n.start) level *= Math.exp(-(t - n.start) / CUT_TC);
  return level;
}

export function rimPoint(glass: Glass, angle: number, out = new Vector3()): Vector3 {
  return out.set(glass.x + Math.cos(angle) * glass.radius, glass.rimY + ON_RIM_LIFT, glass.z + Math.sin(angle) * glass.radius);
}

export function rubAngle(rub: Rub, t: number): number {
  return rub.angle0 + rub.omega * (t - rub.start);
}

/** 住みかの輪の半径 (眠っている間は水晶玉に寄り添う) */
export function homeRadius(t: number, sleepAt: number): number {
  const awake = smoothstep(WAKE_FROM, WAKE_TO, t) * (1 - smoothstep(sleepAt, sleepAt + 3, t));
  return SLEEP_R + (HOME_R - SLEEP_R) * awake;
}

export function awakeness(t: number, sleepAt: number): number {
  return smoothstep(WAKE_FROM, WAKE_TO, t) * (1 - 0.7 * smoothstep(sleepAt, sleepAt + 3, t));
}

function bezier(p: [Vector3, Vector3, Vector3, Vector3], u: number, out: Vector3): Vector3 {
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

const tangentAt = (angle: number) => new Vector3(-Math.sin(angle), 0, Math.cos(angle));

export function buildChoreography(notes: readonly NoteEvent[], layout: Layout): Choreography {
  // 1. こすり: 同じグラスで時間の重なる音 (旋律と内声が同じ音になる所) はひとつにまとめる
  const byGlass: Rub[][] = layout.glasses.map(() => []);
  const sorted = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi);
  const rubs: Rub[] = [];
  for (const n of sorted) {
    const glass = layout.glassOf(n.midi);
    const list = byGlass[glass.index];
    const prev = list[list.length - 1];
    if (prev && n.time < prev.end - 1e-6) {
      const merged: Rub = { ...prev, end: Math.max(prev.end, n.release), velocity: Math.max(prev.velocity, n.velocity), notes: [...prev.notes, n] };
      list[list.length - 1] = merged;
      rubs[rubs.indexOf(prev)] = merged;
      continue;
    }
    const rub: Rub = {
      index: 0,
      glass,
      start: n.time,
      end: n.release,
      velocity: n.velocity,
      notes: [n],
      pool: n.voice === VOICE_MELODY ? POOL_MELODY : POOL_ACCOMP,
      angle0: 0,
      omega: RIM_SPEED / glass.radius,
      next: null,
      fairy: -1,
    };
    list.push(rub);
    rubs.push(rub);
  }
  rubs.forEach((r, i) => ((r as { index: number }).index = i));
  for (const list of byGlass) for (let i = 0; i + 1 < list.length; i++) list[i].next = list[i + 1];

  // 2. 妖精の割り当て (組ごとに、空いている妖精のうち最も近いもの)
  const home = new Vector3(0, HOME_Y, 0);
  const fairies: Fairy[] = [];
  const tmp = new Vector3();
  const tmp2 = new Vector3();
  const endPoint = (r: Rub, out: Vector3) => rimPoint(r.glass, rubAngle(r, r.end), out);
  for (const pool of [POOL_MELODY, POOL_ACCOMP]) {
    const mine: Fairy[] = [];
    for (const rub of rubs.filter((r) => r.pool === pool)) {
      const g = rub.glass;
      // (a) 同じグラスの、ちょうど終わったこすりからそのまま続ける
      let chosen = mine.find((f) => {
        const last = f.rubs[f.rubs.length - 1];
        return last && last.glass === g && Math.abs(last.end - rub.start) < 1e-6;
      });
      if (chosen) {
        const last = chosen.rubs[chosen.rubs.length - 1];
        rub.angle0 = rubAngle(last, last.end);
      } else {
        let best = Infinity;
        for (const f of mine) {
          const last = f.rubs[f.rubs.length - 1];
          const from = last ? endPoint(last, tmp) : tmp.copy(home);
          const arrive = rimPoint(g, Math.atan2(from.z - g.z, from.x - g.x), tmp2);
          const d = from.distanceTo(arrive);
          const lastEnd = last ? last.end : -Infinity;
          if (lastEnd + flightTime(d) <= rub.start && d < best) {
            best = d;
            chosen = f;
          }
        }
        if (!chosen) {
          chosen = { index: -1, pool, rank: mine.length, segs: [], rubs: [] };
          mine.push(chosen);
        }
        const last = chosen.rubs[chosen.rubs.length - 1];
        const from = last ? endPoint(last, tmp) : tmp.copy(home);
        rub.angle0 = Math.atan2(from.z - g.z, from.x - g.x);
      }
      chosen.rubs.push(rub);
    }
    for (const f of mine) {
      (f as { index: number }).index = fairies.length;
      fairies.push(f);
    }
  }
  for (const f of fairies) for (const r of f.rubs) r.fairy = f.index;

  const lastEnd = Math.max(...rubs.map((r) => r.end));
  const n = fairies.length;
  // 曲が終わって全員が帰ったあと、眠りにつく時刻
  let allHome = lastEnd;
  // (道筋を作り終えるまでは、眠りにつくのは遠い先)
  let sleepAt = 1e6;

  const homePos = (f: Fairy, t: number, out = new Vector3()): Vector3 => {
    const a = HOME_OMEGA * t + (2 * Math.PI * f.index) / n;
    const r = homeRadius(t, sleepAt) * (1 + 0.08 * Math.sin(0.9 * t + f.index * 1.7));
    return out.set(Math.cos(a) * r, HOME_Y + 0.05 * Math.sin(1.3 * t + f.index * 2.1), Math.sin(a) * r);
  };

  const makeFly = (t0: number, t1: number, p0: Vector3, p3: Vector3, arriveTangent: Vector3 | null, leaveTangent: Vector3 | null, extra: number): Seg & { kind: 'fly' } => {
    const d = p0.distanceTo(p3);
    const top = Math.max(p0.y, p3.y);
    const lift = 0.12 + 0.22 * d + extra;
    const c1 = p0.clone().lerp(p3, 0.25);
    c1.y = Math.max(p0.y, top - 0.1) + lift;
    if (leaveTangent) c1.addScaledVector(leaveTangent, 0.12);
    const c2 = p3.clone().lerp(p0, 0.25);
    c2.y = Math.max(p3.y, top - 0.1) + lift * 0.6;
    if (arriveTangent) c2.copy(p3).addScaledVector(arriveTangent, -0.1 - 0.08 * d).setY(p3.y + 0.06 + lift * 0.5);
    // 中央の柱と水晶玉をよけて、外側を回り込む
    const ax = p3.x - p0.x;
    const az = p3.z - p0.z;
    const len2 = ax * ax + az * az;
    const u = len2 > 1e-9 ? clamp(-(p0.x * ax + p0.z * az) / len2, 0, 1) : 0;
    let nx = p0.x + ax * u;
    let nz = p0.z + az * u;
    const dc = Math.hypot(nx, nz);
    if (dc < AVOID_R && Math.min(p0.y, p3.y) < HOME_Y + 0.15) {
      if (dc < 1e-3) {
        nx = -az;
        nz = ax;
      }
      const k = ((AVOID_R - dc) * 1.8) / Math.hypot(nx, nz);
      c1.x += nx * k;
      c1.z += nz * k;
      c2.x += nx * k;
      c2.z += nz * k;
    }
    return { kind: 'fly', t0, t1, p: [p0.clone(), c1, c2, p3.clone()] };
  };

  // 道筋がグラス・棚板・柱にぶつかるなら、弧を高くしてやり直す (決定的な手順)
  const plateR = [0, plateRadius(layout, 1), plateRadius(layout, 2)];
  const blocked = (p: Vector3): boolean => {
    const r = Math.hypot(p.x, p.z);
    if (p.y < 0.03) return true;
    for (const ring of [1, 2]) if (r < plateR[ring] + 0.03 && Math.abs(p.y - TIER_Y[ring]) < TIER_PLATE_T / 2 + 0.03) return true;
    if (p.y < FINIAL_Y + FINIAL_R + 0.03 && r < (p.y < FINIAL_Y - FINIAL_R ? COLUMN_R : FINIAL_R) + 0.03) return true;
    for (const g of layout.glasses) {
      if (p.y < g.standY || p.y > g.rimY + 0.012) continue;
      const d = Math.hypot(p.x - g.x, p.z - g.z);
      if (d > g.radius + 0.03) continue;
      const wall = p.y < g.bottomY ? 0.06 * g.radius : profileRadius(p.y - g.bottomY, g.depth) * g.radius;
      if (d < wall + 0.015) return true;
    }
    return false;
  };
  const probe = new Vector3();
  const fly = (t0: number, t1: number, p0: Vector3, p3: Vector3, arriveTangent: Vector3 | null, leaveTangent: Vector3 | null): Seg => {
    let seg = makeFly(t0, t1, p0, p3, arriveTangent, leaveTangent, 0);
    for (let k = 1; k <= 12; k++) {
      let hit = false;
      for (let i = 1; i < 48 && !hit; i++) hit = blocked(bezier(seg.p, i / 48, probe));
      if (!hit) break;
      seg = makeFly(t0, t1, p0, p3, arriveTangent, leaveTangent, 0.08 * k);
    }
    return seg;
  };

  // 3. 道筋
  const finals: { f: Fairy; from: Vector3; t0: number; t1: number; tan: Vector3 }[] = [];
  for (const f of fairies) {
    const segs = f.segs;
    let t = -Infinity;
    let prev: Rub | null = null;
    for (const rub of f.rubs) {
      const g = rub.glass;
      const arrive = rimPoint(g, rub.angle0);
      const arriveTan = tangentAt(rub.angle0);
      if (prev && prev.glass === g && Math.abs(prev.end - rub.start) < 1e-6) {
        // 同じグラスを続けてこする
      } else if (!prev) {
        const F = flightTime(home.distanceTo(arrive));
        segs.push({ kind: 'home', t0: t, t1: rub.start - F });
        segs.push(fly(rub.start - F, rub.start, homePos(f, rub.start - F), arrive, arriveTan, null));
      } else {
        const from = endPoint(prev, new Vector3());
        const leaveTan = tangentAt(rubAngle(prev, prev.end));
        const gap = rub.start - prev.end;
        const F = flightTime(from.distanceTo(arrive));
        const back = flightTime(from.distanceTo(home));
        const out = flightTime(home.distanceTo(arrive));
        if (gap > back + out + 1.2) {
          segs.push(fly(prev.end, prev.end + back, from, homePos(f, prev.end + back), null, leaveTan));
          segs.push({ kind: 'home', t0: prev.end + back, t1: rub.start - out });
          segs.push(fly(rub.start - out, rub.start, homePos(f, rub.start - out), arrive, arriveTan, null));
        } else if (gap - F > 0.35) {
          // 縁から少し浮いて待ち、時刻に合わせて次のグラスへ
          const hover = from.clone().add(new Vector3(0, 0.2, 0)).addScaledVector(leaveTan, 0.06);
          segs.push(fly(prev.end, prev.end + 0.3, from, hover, null, leaveTan));
          segs.push({ kind: 'hover', t0: prev.end + 0.3, t1: rub.start - F, at: hover });
          segs.push(fly(rub.start - F, rub.start, hover, arrive, arriveTan, null));
        } else {
          segs.push(fly(prev.end, rub.start, from, arrive, arriveTan, leaveTan));
        }
      }
      segs.push({ kind: 'rub', t0: rub.start, t1: rub.end, rub });
      prev = rub;
      t = rub.end;
    }
    if (prev) {
      const from = endPoint(prev, new Vector3());
      const back = flightTime(from.distanceTo(home));
      finals.push({ f, from, t0: prev.end, t1: prev.end + back, tan: tangentAt(rubAngle(prev, prev.end)) });
      allHome = Math.max(allHome, prev.end + back);
    }
  }
  sleepAt = allHome + 2;
  // 最後の帰り道 (終点は着いた時刻の住みかの位置なので、眠りにつく時刻が決まってから作る)
  for (const { f, from, t0, t1, tan } of finals) f.segs.push(fly(t0, t1, from, homePos(f, t1), null, tan));
  for (const f of fairies) {
    const last = f.segs[f.segs.length - 1];
    f.segs.push({ kind: 'home', t0: last ? last.t1 : -Infinity, t1: Infinity });
  }

  const segAt = (f: Fairy, t: number): Seg => {
    const s = f.segs;
    let lo = 0;
    let hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s[mid].t0 <= t) lo = mid;
      else hi = mid - 1;
    }
    return s[lo];
  };

  const fairyPosition = (f: Fairy, t: number, out = new Vector3()): Vector3 => {
    const s = segAt(f, t);
    switch (s.kind) {
      case 'home':
        return homePos(f, t, out);
      case 'rub':
        return rimPoint(s.rub.glass, rubAngle(s.rub, t), out);
      case 'hover':
        return out.copy(s.at).setY(s.at.y + 0.025 * Math.sin(Math.PI * clamp((t - s.t0) / 0.8, 0, 1)));
      case 'fly':
        return bezier(s.p, clamp((t - s.t0) / (s.t1 - s.t0), 0, 1), out);
    }
  };

  const fairyRub = (f: Fairy, t: number): Rub | null => {
    const s = segAt(f, t);
    return s.kind === 'rub' && t <= s.t1 ? s.rub : null;
  };

  const fairyGlow = (f: Fairy, t: number): number => {
    const base = 0.35 * awakeness(t, sleepAt);
    const s = segAt(f, t);
    if (s.kind === 'rub') return base + 1.1 * rubLevel(s.rub, t);
    return base;
  };

  const glassLevel = (glass: number, t: number): number => {
    const list = byGlass[glass];
    let sum = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (r.start > t) continue;
      sum += rubLevel(r, t);
      if (t - r.end > 8 * decayOf(r.glass.midi)) break;
    }
    return sum;
  };

  const glassAngle = (glass: number, t: number): number => {
    const list = byGlass[glass];
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (r.start <= t) return rubAngle(r, Math.min(t, r.end));
    }
    return 0;
  };

  return { layout, rubs, rubsByGlass: byGlass, fairies, lastEnd, allHome, fairyPosition, fairyGlow, fairyRub, glassLevel, glassAngle };
}
