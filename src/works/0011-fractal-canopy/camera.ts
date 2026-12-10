import { PerspectiveCamera } from 'three';
import { lerp } from '../../core/math';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';
import { START_TIME, TAIL } from './motion';
import type { Score } from './score';

/**
 * ショット: 台座と止め金・調速機 → 低音の幹 → 第 1 ヴァイオリン (手前の大枝) → 第 2 (右奥) → 3 本そろった全景 →
 * 32 分音符の梢 → 窓の胴と 3 列の鍵 (カノンの仕掛け) → 幹を上って全景 → 下から梢 → 引いて止まる装置。
 * 大枝 0 は手前 (+z)、大枝 1 は右奥、大枝 2 は左奥にある。
 */
export function createCamera(score: Score) {
  const cam = new PerspectiveCamera(38, 1, 0.05, 60);
  const bar = score.timeAtBar;
  const f = score.final;
  const shots: readonly [number, number, number, number, number, number, number, number][] = [
    // 時刻, 方位角, 仰角, 幅, 高さ, 注視点 x, y, z
    [START_TIME, 0.35, 0.12, 1.9, 1.3, 0.25, 0.62, 0.2],
    [-3.2, 0.2, 0.16, 1.9, 1.4, 0.2, 0.72, 0.2],
    [bar(1), 0.05, 0.1, 2.0, 2.4, 0, 1.45, 0.1],
    [bar(3), -0.15, 0.2, 2.4, 2.2, 0, 2.5, 0.45],
    [bar(5), 0.75, 0.24, 2.8, 2.4, 0.3, 2.6, -0.1],
    [bar(7), 0.2, 0.14, 3.4, 4.5, 0, 2.3, 0],
    [bar(11), -0.45, 0.2, 3.4, 4.4, 0, 2.35, 0],
    [bar(15), -0.9, 0.26, 3.4, 4.3, 0, 2.4, 0],
    [bar(19), -0.6, 0.24, 2.4, 2.1, 0, 3.15, 0.2],
    [bar(23), 0.2, 0.2, 2.5, 2.2, 0.1, 3.1, 0],
    [bar(26), 0.08, 0.2, 0.72, 0.5, 0, 0.55, 0.3],
    [bar(30), -0.25, 0.18, 0.85, 0.6, 0, 0.57, 0.3],
    [bar(33), 0.1, 0.12, 3.3, 4.4, 0, 2.3, 0],
    [bar(36), 0.6, -0.12, 2.8, 2.2, 0, 3.1, 0],
    [bar(41), 1.1, 0.2, 3.3, 4.4, 0, 2.3, 0],
    [bar(47), 0.5, 0.3, 2.6, 2.3, 0, 3.0, 0],
    [bar(53), 0.0, 0.18, 3.4, 4.5, 0, 2.3, 0],
    [f, -0.1, 0.16, 3.6, 4.6, 0, 2.25, 0],
    [f + TAIL, -0.25, 0.12, 4.2, 5.0, 0, 2.2, 0],
  ];
  const times = shots.map((s) => s[0]);
  const column = (i: number) => shots.map((s) => s[i]);
  const [az, el, w, h, cx, cy, cz] = [1, 2, 3, 4, 5, 6, 7].map(column);

  return {
    cam,
    update(t: number, aspect: number, reducedMotion: boolean) {
      if (cam.aspect !== aspect) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
      const wide = landscapeness(aspect);
      const at = (values: number[], still: number) => reducedMotion ? still : splineAt(times, values, t);
      const a = at(az, 0.1);
      const e = at(el, 0.14);
      const d = fitDistance({
        width: at(w, 3.5) * lerp(0.82, 1, wide), height: at(h, 4.6), depth: lerp(1.4, 1.8, wide), fovDeg: cam.fov, aspect,
      });
      const x = at(cx, 0);
      const y = at(cy, 2.3);
      const z = at(cz, 0);
      cam.position.set(x + d * Math.sin(a) * Math.cos(e), Math.max(0.25, y + d * Math.sin(e)), z + d * Math.cos(a) * Math.cos(e));
      cam.lookAt(x, y, z);
    },
  };
}
