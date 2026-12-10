import { PerspectiveCamera } from 'three';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';
import { FRONT } from './layout';

export interface Shot {
  at: number;
  /** 方位角 (rad)。0 = 正面 (+z)。月はつねに正面の奥にある */
  az: number;
  /** 仰角 (rad)。上から見下ろすほど大きい */
  el: number;
  /** 基準距離に対する倍率 */
  dist: number;
  /** 見つめる高さ */
  lookY: number;
}

/**
 * カメラワーク。楽曲の構成に合わせたショットをなめらかに補間する (音楽時刻の関数)。
 * 月を背景に保つため、正面からの方位のずれは ±0.6 rad 程度に収める。
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 1, 0.05, 260);
  private readonly times: number[];
  private readonly series: Record<'az' | 'el' | 'dist' | 'lookY', number[]>;

  constructor(shots: Shot[]) {
    this.times = shots.map((s) => s.at);
    this.series = {
      az: shots.map((s) => s.az),
      el: shots.map((s) => s.el),
      dist: shots.map((s) => s.dist),
      lookY: shots.map((s) => s.lookY),
    };
  }

  update(t: number, aspect: number, reducedMotion: boolean): void {
    const cam = this.camera;
    const land = landscapeness(aspect);
    cam.fov = 48 - 10 * land;
    cam.aspect = aspect;
    let az: number;
    let el: number;
    let distMul: number;
    let lookY: number;
    if (reducedMotion) {
      // 動きを減らす設定: 湖と灯籠の輪と月が見える固定の構図
      az = 0.1;
      el = 0.15;
      distMul = 1.05;
      lookY = 1.8;
    } else {
      az = splineAt(this.times, this.series.az, t);
      el = splineAt(this.times, this.series.el, t);
      distMul = splineAt(this.times, this.series.dist, t);
      lookY = splineAt(this.times, this.series.lookY, t);
    }
    // 縦長画面は横の画角が狭いので、月が画面から外れないよう回り込みを小さくする
    az *= 0.35 + 0.65 * land;
    // 縦長: 灯籠の輪の幅に合わせる / 横長: 鈴の螺旋の高さに合わせる
    const base = fitDistance({ width: 5.8, height: 4.6, depth: 2.4, fovDeg: cam.fov, aspect });
    const dist = base * distMul;
    const a = FRONT + az;
    const cosEl = Math.cos(el);
    cam.position.set(Math.cos(a) * cosEl * dist, lookY + Math.sin(el) * dist, Math.sin(a) * cosEl * dist);
    cam.lookAt(0, lookY, 0);
    cam.updateProjectionMatrix();
  }
}
