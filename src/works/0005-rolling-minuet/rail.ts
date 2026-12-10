import { Vector3 } from 'three';
import { G, ROLL_ENERGY } from './physics';

/**
 * レール (またはガラス管) の上を転がる鉄球。points は球の中心が通る道筋 (細かい折れ線)。
 * 速さはエネルギー保存 v² = v₀² + 2g(y₀ − y) / (7/5) で決まり、所要時間は ds / v の積分。
 * 事前に計算した表を引くだけなので、音楽時刻の純粋な関数として位置を求められる。
 */
export class Rail {
  /** 各点までの道のり */
  readonly cum: Float64Array;
  /** 各点の速さ */
  readonly speed: Float64Array;
  /** 各点に着く時刻 (入口 = 0) */
  readonly time: Float64Array;
  readonly duration: number;
  readonly length: number;
  readonly minSpeed: number;

  constructor(
    readonly points: Vector3[],
    readonly v0: number,
  ) {
    const n = points.length;
    this.cum = new Float64Array(n);
    this.speed = new Float64Array(n);
    this.time = new Float64Array(n);
    const y0 = points[0].y;
    let minSpeed = Infinity;
    for (let i = 0; i < n; i++) {
      if (i > 0) this.cum[i] = this.cum[i - 1] + points[i].distanceTo(points[i - 1]);
      const v2 = v0 * v0 + (2 * G * (y0 - points[i].y)) / ROLL_ENERGY;
      this.speed[i] = Math.sqrt(Math.max(v2, 0));
      minSpeed = Math.min(minSpeed, this.speed[i]);
      if (i > 0) {
        const ds = this.cum[i] - this.cum[i - 1];
        // 台形則 (1/v の平均)。速さ 0 の点は通れない (minSpeed で検査する)
        this.time[i] = this.time[i - 1] + 0.5 * ds * (1 / Math.max(this.speed[i - 1], 1e-3) + 1 / Math.max(this.speed[i], 1e-3));
      }
    }
    this.minSpeed = minSpeed;
    this.duration = this.time[n - 1];
    this.length = this.cum[n - 1];
  }

  private index(t: number): number {
    const T = this.time;
    let lo = 0;
    let hi = T.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (T[mid] <= t) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** 入口から t 秒後の位置 */
  positionAt(t: number, out = new Vector3()): Vector3 {
    if (t <= 0) return out.copy(this.points[0]);
    if (t >= this.duration) return out.copy(this.points[this.points.length - 1]);
    const i = this.index(t);
    const u = (t - this.time[i]) / (this.time[i + 1] - this.time[i]);
    return out.copy(this.points[i]).lerp(this.points[i + 1], u);
  }

  /** 入口から t 秒後の速度 */
  velocityAt(t: number, out = new Vector3()): Vector3 {
    const n = this.points.length;
    const i = Math.min(n - 2, this.index(Math.min(Math.max(t, 0), this.duration)));
    const u = Math.min(1, Math.max(0, (t - this.time[i]) / (this.time[i + 1] - this.time[i])));
    const s = this.speed[i] + (this.speed[i + 1] - this.speed[i]) * u;
    return out.subVectors(this.points[i + 1], this.points[i]).normalize().multiplyScalar(s);
  }

  /** 出口の速度 */
  exitVelocity(out = new Vector3()): Vector3 {
    const n = this.points.length;
    return out.subVectors(this.points[n - 1], this.points[n - 2]).normalize().multiplyScalar(this.speed[n - 1]);
  }
}

/** 3 次ベジェ曲線を細かい折れ線にする */
export function bezierPoints(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, n: number): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const v = 1 - u;
    out.push(
      new Vector3()
        .addScaledVector(p0, v * v * v)
        .addScaledVector(p1, 3 * v * v * u)
        .addScaledVector(p2, 3 * v * u * u)
        .addScaledVector(p3, u * u * u),
    );
  }
  return out;
}
