import { smoothstep } from '../../core/math';
import type { HarpScore } from './score';

/**
 * ダンパー: 弦の平面の裏から、フェルトを張った 1 本の棒を全部の弦に同時に当てて響きを止める。
 *
 * ピアノの楽譜のペダル記号と音価を、この 1 本の棒の動きに置き換える:
 *  ・音が「止まるべき時刻」は、ペダルの区間の中なら区間の終わり、外なら楽譜の音価の終わり
 *  ・棒は全部の弦を一度に止めるので、止めてよいのは「鳴っている音がすべて止まるべき時刻を
 *    過ぎている」瞬間だけ。そこで、次の音をはじく直前に棒を当てる
 *  ・止めてよい瞬間が来ない間 (長い音の下で短い音が動くところ) は、ハープらしく響きを残す
 * 棒が弦に触れている間は、どの弦もはじかない。
 */
export const DAMP_LEAD = 0.01;
export const DAMP_MAX = 0.04;
export const DAMP_MIN = 0.015;
/** 棒が弦へ寄る・離れる時間 */
export const DAMP_RAMP = 0.035;
/** ダンパーが当たったあとの音の減衰の時定数 (秒) */
export const DAMP_TAU = 0.025;

export interface DampWindow {
  /** 棒が弦に触れている区間 */
  readonly c0: number;
  readonly c1: number;
}

export interface Damping {
  readonly windows: readonly DampWindow[];
  /** 音符ごとの、響きが止まり始める時刻 (ダンパーか、同じ弦を次にはじいた時刻。なければ Infinity) */
  readonly ringEnd: Float64Array;
  /** 音符ごとの「止まるべき時刻」 */
  readonly intendedEnd: Float64Array;
}

export function planDamping(score: HarpScore): Damping {
  const notes = score.notes;
  const tol = 0.02;
  const intendedEnd = new Float64Array(notes.length);
  for (const n of notes) {
    const end = n.time + n.duration;
    let e = end;
    for (const [a, b] of score.pedal) if (a <= end + 1e-9 && end < b - 1e-9) e = Math.max(e, b);
    intendedEnd[n.id] = e;
  }
  const onsets = [...new Set(notes.map((n) => n.time))].sort((a, b) => a - b);
  const windows: DampWindow[] = [];
  const ringing = new Set<number>();
  let k = 0;
  const byTime = [...notes].sort((a, b) => a.time - b.time);
  for (let j = 0; j < onsets.length; j++) {
    const t = onsets[j];
    // t より前にはじかれた音を「鳴っている」に加える
    while (k < byTime.length && byTime[k].time < t - 1e-9) ringing.add(byTime[k++].id);
    if (ringing.size === 0) continue;
    let wanted = false;
    let allowed = true;
    for (const id of ringing) {
      if (intendedEnd[id] <= t + tol) wanted = true;
      else allowed = false;
    }
    if (!wanted || !allowed) continue;
    const prev = j > 0 ? onsets[j - 1] : -Infinity;
    const c1 = t - DAMP_LEAD;
    const c0 = Math.max(t - DAMP_MAX, prev + DAMP_MIN);
    if (c1 - c0 < DAMP_MIN) continue;
    windows.push({ c0, c1 });
    ringing.clear();
  }
  // 響きが止まり始める時刻: その音のあとで最初にダンパーが触れた時刻か、同じ弦を次にはじいた時刻
  const ringEnd = new Float64Array(notes.length).fill(Infinity);
  const lastOnString = new Map<number, number>();
  for (const n of byTime) {
    const prev = lastOnString.get(n.midi);
    if (prev !== undefined) ringEnd[prev] = Math.min(ringEnd[prev], n.time);
    lastOnString.set(n.midi, n.id);
  }
  let w = 0;
  for (const n of byTime) {
    while (w < windows.length && windows[w].c0 <= n.time) w++;
    if (w < windows.length) ringEnd[n.id] = Math.min(ringEnd[n.id], windows[w].c0);
  }
  return { windows, ringEnd, intendedEnd };
}

/** ダンパーの棒の寄り具合 0 (離れている) .. 1 (弦に触れている) */
export function damperContact(d: Damping, t: number): number {
  const ws = d.windows;
  let lo = 0;
  let hi = ws.length - 1;
  let j = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ws[mid].c0 - DAMP_RAMP <= t) {
      j = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  let p = 0;
  for (let i = Math.max(0, j - 2); i <= Math.min(ws.length - 1, j + 1); i++) {
    const w = ws[i];
    const v = Math.min(smoothstep(w.c0 - DAMP_RAMP, w.c0, t), 1 - smoothstep(w.c1, w.c1 + DAMP_RAMP, t));
    p = Math.max(p, v);
  }
  return p;
}
