import { PerspectiveCamera } from 'three';
import { fitDistance, landscapeness, splineAt, visibleHeight } from '../../core/render/framing';
import type { NoteEvent } from '../../core/timeline/types';
import { barAngle, contactPoint } from './layout';
import { KEY_ANGLE } from './scene/tower';

export interface Shot {
  at: number;
  /** 方位角 (rad)。塔の周りを回る位置 */
  az: number;
  /** 仰角 (rad)。上から見下ろすほど大きい */
  el: number;
  /** 基準距離に対する倍率 */
  dist: number;
  /** 演奏中の高さを追う度合い 0..1 */
  follow: number;
}

/**
 * カメラワーク。音楽の構成に合わせたショットをキーフレームとして並べ、
 * なめらかに補間する。すべて音楽時刻の関数なので一時停止や復帰で破綻しない。
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 1, 0.05, 200);
  private readonly shotTimes: number[];
  private readonly series: Record<'az' | 'el' | 'dist' | 'follow', number[]>;
  private readonly activityTimes: number[] = [];
  private readonly activityY: number[] = [];

  constructor(shots: Shot[], notes: readonly NoteEvent[]) {
    this.shotTimes = shots.map((s) => s.at);
    this.series = {
      az: shots.map((s) => s.az),
      el: shots.map((s) => s.el),
      dist: shots.map((s) => s.dist),
      follow: shots.map((s) => s.follow),
    };
    // 演奏の高さ (どのあたりのバーが鳴っているか) をなめらかにした曲線
    const end = notes[notes.length - 1].time + 4;
    const sigma = 1.6;
    for (let t = -6; t <= end; t += 0.25) {
      let wsum = 0;
      let ysum = 0;
      for (const n of notes) {
        const d = n.time - t;
        if (d < -3 * sigma || d > 3 * sigma) continue;
        const w = Math.exp(-(d * d) / (2 * sigma * sigma));
        wsum += w;
        ysum += w * contactPoint(n.midi).y;
      }
      this.activityTimes.push(t);
      this.activityY.push(wsum > 0.01 ? ysum / wsum : FRAME_MID);
    }
  }

  update(t: number, aspect: number, reducedMotion: boolean): void {
    const cam = this.camera;
    const land = landscapeness(aspect);
    cam.fov = 48 - 10 * land;
    cam.aspect = aspect;

    let az: number;
    let el: number;
    let distMul: number;
    let follow: number;
    if (reducedMotion) {
      // 動きを減らす設定: 塔全体が見える固定の構図
      az = KEY_ANGLE + 0.12;
      el = 0.16;
      distMul = 1.0;
      follow = 0;
    } else {
      az = splineAt(this.shotTimes, this.series.az, t);
      el = splineAt(this.shotTimes, this.series.el, t);
      distMul = splineAt(this.shotTimes, this.series.dist, t);
      follow = splineAt(this.shotTimes, this.series.follow, t);
    }
    // 縦長画面では塔の幅いっぱいが基準なので、それ以上は寄らない
    distMul = Math.max(distMul, 1.02 - 0.17 * land);

    // 縦長: 塔の幅に合わせる / 横長: 高さに合わせて少し寄る
    const base = fitDistance({
      width: 3.6 - 0.35 * (1 - land),
      height: 6.0 - 1.4 * land,
      depth: 1.5,
      fovDeg: cam.fov,
      aspect,
    });
    const dist = base * distMul;
    // 画面に塔の全高が収まらないときだけ、演奏している高さを追いかける
    const visH = visibleHeight(dist - 1.5, cam.fov);
    const need = Math.min(1, Math.max(0, (6.8 - visH) / 2.6));
    const activity = this.activityAt(t);
    const targetY = FRAME_MID + (activity - FRAME_MID) * follow * need;

    const cosEl = Math.cos(el);
    cam.position.set(Math.cos(az) * cosEl * dist, targetY + Math.sin(el) * dist, Math.sin(az) * cosEl * dist);
    cam.lookAt(0, targetY, 0);
    cam.updateProjectionMatrix();
  }

  private activityAt(t: number): number {
    const ts = this.activityTimes;
    if (t <= ts[0]) return this.activityY[0];
    const i = Math.min(ts.length - 2, Math.floor((t - ts[0]) / 0.25));
    if (i >= ts.length - 1 || i < 0) return this.activityY[this.activityY.length - 1];
    const u = (t - ts[i]) / 0.25;
    return this.activityY[i] + (this.activityY[i + 1] - this.activityY[i]) * Math.min(1, Math.max(0, u));
  }
}

/** 装置全体 (台座からランタンまで) の高さの中央 */
const FRAME_MID = 3.2;

/** 第 24〜31 小節でハンマーの振りを真横から見る方位 */
export function hammerProfileAzimuth(midi: number): number {
  return barAngle(midi) - Math.PI / 2;
}
