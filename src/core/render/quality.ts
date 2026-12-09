/**
 * 端末性能に応じた描画品質。
 * 初期値は端末の特徴から推定し、実行中はフレーム時間を見て段階的に下げる。
 */
export type QualityLevel = 0 | 1 | 2;

export interface QualityProfile {
  level: QualityLevel;
  /** devicePixelRatio の上限 */
  maxPixelRatio: number;
  /** 発光 (ブルーム) の有無 */
  bloom: boolean;
  /** 影の有無 */
  shadows: boolean;
  /** MSAA の有無 */
  antialias: boolean;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  0: { level: 0, maxPixelRatio: 1.25, bloom: false, shadows: false, antialias: false },
  1: { level: 1, maxPixelRatio: 1.75, bloom: true, shadows: false, antialias: true },
  2: { level: 2, maxPixelRatio: 2, bloom: true, shadows: true, antialias: true },
};

export interface DeviceHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  coarsePointer: boolean;
  shortSide: number;
  forced?: QualityLevel | null;
}

export function estimateQuality(h: DeviceHints): QualityLevel {
  if (h.forced !== undefined && h.forced !== null) return h.forced;
  const cores = h.hardwareConcurrency ?? 4;
  const mem = h.deviceMemory ?? 4;
  if (cores <= 2 || mem <= 2) return 0;
  // スマートフォン・タブレットは発熱と電池を考慮して中品質から始める
  if (h.coarsePointer) return cores >= 6 && mem >= 4 ? 1 : 0;
  return cores >= 4 ? 2 : 1;
}

/**
 * フレーム時間の監視。重い状態が続いたら品質を 1 段階下げる。
 * 一度下げた品質は上げない (振動による画質の揺れを避ける)。
 */
export class FrameBudget {
  private avg = 16;
  private slowFrames = 0;
  private warmup = 90;

  constructor(private readonly budgetMs = 1000 / 45) {}

  /** 品質を下げるべきなら true */
  sample(frameMs: number): boolean {
    if (frameMs <= 0 || frameMs > 250) return false; // タブ復帰などの外れ値
    this.avg += (frameMs - this.avg) * 0.05;
    if (this.warmup > 0) {
      this.warmup--;
      return false;
    }
    if (this.avg > this.budgetMs) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 2);
    if (this.slowFrames > 120) {
      this.slowFrames = 0;
      this.warmup = 120;
      this.avg = 16;
      return true;
    }
    return false;
  }
}
