/**
 * テンポマップ: 楽譜上の位置 (ステップ) と音楽時刻 (秒) を相互変換する。
 * ステップごとの長さを積算して保持するため、テンポ変化 (リタルダンド等) を
 * 任意に表現でき、浮動小数の誤差が蓄積しない。
 */
export interface TempoMap {
  readonly totalSteps: number;
  /** ステップ位置 (小数可) → 秒 */
  timeAt(step: number): number;
  /** 秒 → ステップ位置 (小数) */
  stepAt(time: number): number;
}

export function createTempoMap(
  totalSteps: number,
  secondsPerStep: (step: number) => number,
): TempoMap {
  if (totalSteps <= 0) throw new Error('totalSteps must be positive');
  const cum = new Float64Array(totalSteps + 1);
  for (let i = 0; i < totalSteps; i++) {
    const d = secondsPerStep(i);
    if (!(d > 0)) throw new Error(`Invalid step duration at ${i}: ${d}`);
    cum[i + 1] = cum[i] + d;
  }
  const lastDur = cum[totalSteps] - cum[totalSteps - 1];
  const firstDur = cum[1];

  return {
    totalSteps,
    timeAt(step: number): number {
      if (step <= 0) return step * firstDur;
      if (step >= totalSteps) return cum[totalSteps] + (step - totalSteps) * lastDur;
      const i = Math.floor(step);
      return cum[i] + (step - i) * (cum[i + 1] - cum[i]);
    },
    stepAt(time: number): number {
      if (time <= 0) return time / firstDur;
      if (time >= cum[totalSteps]) return totalSteps + (time - cum[totalSteps]) / lastDur;
      let lo = 0;
      let hi = totalSteps;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= time) lo = mid;
        else hi = mid;
      }
      return lo + (time - cum[lo]) / (cum[lo + 1] - cum[lo]);
    },
  };
}
