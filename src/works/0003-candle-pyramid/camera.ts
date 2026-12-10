import { PerspectiveCamera, Vector3 } from 'three';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';

export interface Shot {
  at: number;
  /** 方位角 (rad)。0 = 正面 (+z) */
  az: number;
  /** 仰角 (rad) */
  el: number;
  /** 基準距離 (ピラミッド全体が収まる距離) に対する倍率 */
  dist: number;
  /** 見つめる高さ */
  lookY: number;
  /** 注視点を軸 (0) から櫛の中ほど (1) へ寄せる度合い */
  focus: number;
}

/**
 * カメラワーク。全体 → 櫛のそば (ピンが歯を弾く様子) → 上から円盤 → 人形の段、と見どころを移す。
 * すべて音楽時刻の関数。
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 1, 0.03, 120);
  private readonly times: number[];
  private readonly series: Record<'az' | 'el' | 'dist' | 'lookY' | 'focus', number[]>;
  private readonly target = new Vector3();

  constructor(
    shots: Shot[],
    private readonly combPoint: Vector3,
  ) {
    this.times = shots.map((s) => s.at);
    this.series = {
      az: shots.map((s) => s.az),
      el: shots.map((s) => s.el),
      dist: shots.map((s) => s.dist),
      lookY: shots.map((s) => s.lookY),
      focus: shots.map((s) => s.focus),
    };
  }

  update(t: number, aspect: number, reducedMotion: boolean): void {
    const cam = this.camera;
    const land = landscapeness(aspect);
    cam.fov = 48 - 10 * land;
    cam.aspect = aspect;
    const at = (k: keyof CameraRig['series']) => splineAt(this.times, this.series[k], t);
    const az = reducedMotion ? -0.15 : at('az');
    const el = reducedMotion ? 0.2 : at('el');
    const distMul = reducedMotion ? 1.0 : at('dist');
    const lookY = reducedMotion ? 2.3 : at('lookY');
    const focus = reducedMotion ? 0 : Math.min(1, Math.max(0, at('focus')));
    // 縦長: ガラス球の幅に合わせる / 横長: 煙突までの高さに合わせる
    const base = fitDistance({ width: 6.1, height: 5.3, depth: 3.0, fovDeg: cam.fov, aspect });
    // 寄るショットは縦長画面ほど基準距離が遠いので、少し強めに寄せる
    const dist = base * distMul * (1 - 0.25 * focus * (1 - land));
    this.target.set(this.combPoint.x * focus, lookY, this.combPoint.z * focus);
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
