import { PerspectiveCamera, Vector3 } from 'three';
import { smoothstep } from '../../core/math';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';
import { railY, stringX } from './harp';
import { performanceTimes } from './score';
import type { ShuttlePlan } from './shuttles';

/** 全体を見る構え */
const WIDE_TARGET = new Vector3(0.47, 0.84, 0);
const GRID = 0.05;
const SIGMA = 0.9;

/**
 * カメラワーク (音楽時刻 t の純粋な関数)。
 * はじかれている弦のあたり (はじく位置を前後 1 秒ほどの重みで平均した点) を、少し上から見つめる。
 * 距離と向きは曲の区分ごとに変える: 主題は近く、ヘ長調の部分はやや引き、低音の連打の部分は
 * 低音側から低く、アルペッジョの下行は広く。前奏と終わりはハープの全体を見せる。
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 0.01, 60);
  private readonly t0: number;
  private readonly sx: Float32Array;
  private readonly sy: Float32Array;
  private readonly keyT: number[] = [];
  private readonly keyDist: number[] = [];
  private readonly keyAz: number[] = [];
  private readonly keyEl: number[] = [];
  private readonly look = new Vector3();

  constructor(
    plan: ShuttlePlan,
    private readonly startTime: number,
    private readonly lastTime: number,
  ) {
    this.t0 = startTime;
    const n = Math.ceil((lastTime + 4 - startTime) / GRID) + 1;
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    const plucks = [...plan.plucks].sort((a, b) => a.time - b.time);
    const times = plucks.map((p) => p.time);
    let lo = 0;
    let px = 0.45;
    let py = 0.45;
    for (let g = 0; g < n; g++) {
      const t = startTime + g * GRID + 0.25;
      while (lo < times.length && times[lo] < t - 3 * SIGMA) lo++;
      let wx = 0;
      let wy = 0;
      let w = 0;
      for (let j = lo; j < times.length && times[j] <= t + 3 * SIGMA; j++) {
        const p = plucks[j];
        const d = (times[j] - t) / SIGMA;
        const wt = Math.exp(-0.5 * d * d);
        const x = stringX(p.midi);
        wx += wt * x;
        wy += wt * railY(p.shuttle, x);
        w += wt;
      }
      if (w > 0.05) {
        const a = Math.min(1, w / 0.6);
        px = px + (wx / w - px) * a;
        py = py + (wy / w - py) * a;
      }
      this.sx[g] = px;
      this.sy[g] = py;
    }
    // 区分ごとの構え (距離 m, 方位 rad: 正で高音側から, 仰角 rad)
    const at = (tick: number, k = 0) => performanceTimes(tick)[k];
    const keys: [number, number, number, number][] = [
      [0, 0.78, 0.3, 0.16],
      [at(4224), 0.72, -0.15, 0.12],
      [at(5184), 0.7, -0.35, 0.2],
      [at(8448), 0.8, 0.2, 0.14],
      [at(5184, 1), 0.72, -0.3, 0.22],
      [at(8448, 1), 0.82, 0.25, 0.12],
      [at(13824), 0.95, 0.35, 0.2],
      [at(17280), 0.85, -0.2, 0.14],
      [at(22272), 0.78, 0.1, 0.1],
      [at(24576), 0.74, -0.3, 0.2],
      [at(30336), 0.82, 0.25, 0.14],
      [at(34560), 1.05, -0.45, 0.06],
      [at(40000), 1.0, -0.15, 0.1],
      [at(44928), 1.25, 0.15, 0.16],
      [at(47808), 0.95, 0.3, 0.14],
      [at(52000), 0.8, -0.1, 0.12],
      [lastTime, 0.85, 0.1, 0.15],
    ];
    for (const [t, d, az, el] of keys) {
      if (!Number.isFinite(t)) throw new Error('Camera key outside the score');
      this.keyT.push(t);
      this.keyDist.push(d);
      this.keyAz.push(az);
      this.keyEl.push(el);
    }
  }

  /** 時刻 t に見つめる点 (はじかれている弦のあたり) */
  subject(t: number, out: Vector3): Vector3 {
    const g = Math.min(this.sx.length - 1, Math.max(0, (t - this.t0) / GRID));
    const i = Math.min(this.sx.length - 2, Math.floor(g));
    const u = g - i;
    return out.set(this.sx[i] + (this.sx[i + 1] - this.sx[i]) * u, this.sy[i] + (this.sy[i + 1] - this.sy[i]) * u, 0);
  }

  update(t: number, aspect: number, reducedMotion: boolean): void {
    const cam = this.camera;
    const land = landscapeness(aspect);
    cam.fov = 48 - 8 * land;
    cam.aspect = aspect;

    const follow = reducedMotion ? 0 : smoothstep(this.startTime + 1.5, -0.3, t) * (1 - smoothstep(this.lastTime + 1, this.lastTime + 6, t));
    const f = follow * follow * (3 - 2 * follow);

    // 近づいた構え
    const s = this.subject(t, new Vector3());
    const look = new Vector3(Math.min(1.0, Math.max(0.08, s.x)), s.y + 0.12, 0);
    const dist = splineAt(this.keyT, this.keyDist, t) * (1.3 - 0.4 * land);
    const az = splineAt(this.keyT, this.keyAz, t) + 0.05 * Math.sin(t * 0.21);
    const el = splineAt(this.keyT, this.keyEl, t);
    const near = new Vector3(look.x + Math.sin(az) * Math.cos(el) * dist, look.y + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);

    // 全体の構え
    // 縦長の画面では低音側から斜めに見て、横幅を詰める
    // 前奏ではゆっくり回り込み、終わりは逆側から少しずつ戻る (どちらも正面の側から見る)
    const drift = t < this.lastTime / 2 ? 0.02 * (t - this.startTime) : -0.12 + 0.02 * (t - this.lastTime);
    const wAz = -0.55 + 0.37 * land + drift;
    const wideDist = fitDistance({ width: 1.5 * Math.cos(wAz) + 0.3 * Math.abs(Math.sin(wAz)), height: 1.75, depth: 0.25, fovDeg: cam.fov, aspect });
    const wide = new Vector3(
      WIDE_TARGET.x + Math.sin(wAz) * wideDist,
      WIDE_TARGET.y + 0.12 * wideDist,
      Math.cos(wAz) * wideDist,
    );

    cam.position.lerpVectors(wide, near, f);
    this.look.lerpVectors(WIDE_TARGET, look, f);
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();
  }
}
