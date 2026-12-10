import { PerspectiveCamera, Vector3 } from 'three';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';

export interface Shot {
  at: number;
  /** 方位角 (rad)。0 = 正面 (+z) */
  az: number;
  /** 仰角 (rad) */
  el: number;
  /** 基準距離 (テーブル全体が収まる距離) に対する倍率 */
  dist: number;
  /** 注視点 (x, y, z) */
  fx: number;
  lookY: number;
  fz: number;
}

const KEYS = ['az', 'el', 'dist', 'fx', 'lookY', 'fz'] as const;

/**
 * カメラワーク: 眠る妖精 → テーブル全体 → 旋律を奏でる段 → 上から (音階のらせん) →
 * 水面すれすれ (さざ波) → 終わりに妖精が帰る水晶玉。すべて音楽時刻の関数。
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 1, 0.03, 80);
  private readonly times: number[];
  private readonly series: Record<(typeof KEYS)[number], number[]>;
  private readonly target = new Vector3();

  constructor(shots: Shot[]) {
    this.times = shots.map((s) => s.at);
    this.series = Object.fromEntries(KEYS.map((k) => [k, shots.map((s) => s[k])])) as CameraRig['series'];
  }

  update(t: number, aspect: number, reducedMotion: boolean): void {
    const cam = this.camera;
    const land = landscapeness(aspect);
    cam.fov = 46 - 8 * land;
    cam.aspect = aspect;
    const at = (k: (typeof KEYS)[number]) => splineAt(this.times, this.series[k], t);
    const az = reducedMotion ? 0 : at('az');
    const el = reducedMotion ? 0.5 : at('el');
    const distMul = reducedMotion ? 1 : at('dist');
    // 縦長: テーブルの手前半分の幅に合わせる (両端の鉢は少し切れてよい) / 横長: 高さに合わせる
    const base = fitDistance({ width: 4.3, height: 2.6, depth: 2.2, fovDeg: cam.fov, aspect });
    const dist = base * distMul;
    if (reducedMotion) this.target.set(0, 0.6, 0.3);
    // 縦長画面では上が空きやすいので、注視点を少し下げて装置を画面の中ほどに置く
    else this.target.set(at('fx'), at('lookY') - 0.22 * (1 - land) * Math.cos(at('el')), at('fz'));
    const a = Math.PI / 2 + az;
    const cosEl = Math.cos(el);
    cam.position.set(
      this.target.x + Math.cos(a) * cosEl * dist,
      this.target.y + Math.sin(el) * dist,
      this.target.z + Math.sin(a) * cosEl * dist,
    );
    cam.lookAt(this.target);
    cam.updateProjectionMatrix();
  }
}
