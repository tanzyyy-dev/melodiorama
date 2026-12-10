import { DAMP_TAU, type Damping } from './damper';
import { LOWEST_MIDI, RAIL_OFFSETS, STRING_COUNT, stringLength, stringRadius, stringX } from './harp';
import { fundamentalDecay } from './instrument';
import { releaseOffset, shuttlePose, type ShuttlePlan, type ShuttlePose } from './shuttles';

/** ピックの先の革の半径 (m) */
export const TIP_RADIUS = 0.0015;

/**
 * 弦の見え方 (音楽時刻 t の純粋な関数)。
 *  ・はじく前: ピックに押されて、はじく高さを頂点とする「く」の字に曲がる (defl, beta)
 *  ・はじいた後: 速すぎて目に見えない振動が、弦の幅の帯 (振れ幅 amp) として見える。
 *    振れ幅は外れたときの押し込み量から始まり、音と同じ時定数で減衰し、ダンパーで急に止まる
 */
export interface StringLook {
  /** 弦の中ほどの振れ幅 (m) */
  readonly amp: Float32Array;
  /** ピックに押された横方向のずれ (m、はじく高さで) */
  readonly defl: Float32Array;
  /** 押されている高さ (弦の長さに対する割合) */
  readonly beta: Float32Array;
}

interface StringPlucks {
  times: Float64Array;
  amps: Float64Array;
  ends: Float64Array;
}

export class Vibrations {
  private readonly perString: StringPlucks[];
  private readonly byShuttle: { sweepStart: Float64Array; time: Float64Array; idx: number[] }[];
  private readonly pose: ShuttlePose = { x: 0, q: 0 };

  constructor(
    private readonly plan: ShuttlePlan,
    damping: Damping,
  ) {
    const lists: { t: number; a: number; e: number }[][] = Array.from({ length: STRING_COUNT }, () => []);
    for (const p of plan.plucks) {
      lists[p.midi - LOWEST_MIDI].push({ t: p.time, a: releaseOffset(p.velocity) + TIP_RADIUS + stringRadius(p.midi), e: damping.ringEnd[p.noteId] });
    }
    this.perString = lists.map((l) => {
      l.sort((a, b) => a.t - b.t);
      return { times: Float64Array.from(l, (x) => x.t), amps: Float64Array.from(l, (x) => x.a), ends: Float64Array.from(l, (x) => x.e) };
    });
    this.byShuttle = plan.segments.map((_, k) => {
      const idx = plan.plucks.map((p, j) => (p.shuttle === k ? j : -1)).filter((j) => j >= 0);
      idx.sort((a, b) => plan.plucks[a].time - plan.plucks[b].time);
      return { sweepStart: Float64Array.from(idx, (j) => plan.plucks[j].sweepStart), time: Float64Array.from(idx, (j) => plan.plucks[j].time), idx };
    });
  }

  createLook(): StringLook {
    return { amp: new Float32Array(STRING_COUNT), defl: new Float32Array(STRING_COUNT), beta: new Float32Array(STRING_COUNT).fill(0.1) };
  }

  /** 弦 i の振れ幅 */
  amplitude(i: number, t: number): number {
    const s = this.perString[i];
    const j = lastAtOrBefore(s.times, t);
    if (j < 0) return 0;
    const tp = s.times[j];
    let a = s.amps[j] * Math.exp(-(t - tp) / fundamentalDecay(i + LOWEST_MIDI));
    if (t > s.ends[j]) a *= Math.exp(-(t - s.ends[j]) / DAMP_TAU);
    return a < 2e-6 ? 0 : a;
  }

  sample(t: number, out: StringLook): StringLook {
    for (let i = 0; i < STRING_COUNT; i++) {
      out.amp[i] = this.amplitude(i, t);
      out.defl[i] = 0;
    }
    // ピックに押されている弦
    for (let k = 0; k < this.byShuttle.length; k++) {
      const b = this.byShuttle[k];
      const j = lastAtOrBefore(b.sweepStart, t);
      if (j < 0 || t >= b.time[j]) continue;
      const p = this.plan.plucks[b.idx[j]];
      shuttlePose(this.plan, k, t, this.pose);
      if (this.pose.q < 0.999) continue;
      const i = p.midi - LOWEST_MIDI;
      const push = p.dir * (this.pose.x - stringX(p.midi)) + TIP_RADIUS + stringRadius(p.midi);
      if (push <= 0) continue;
      out.defl[i] = p.dir * push;
      out.beta[i] = RAIL_OFFSETS[k] / stringLength(p.midi);
      out.amp[i] = 0;
    }
    return out;
  }
}

function lastAtOrBefore(a: Float64Array, t: number): number {
  let lo = 0;
  let hi = a.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
