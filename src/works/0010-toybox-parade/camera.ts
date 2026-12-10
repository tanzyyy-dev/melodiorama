import { PerspectiveCamera } from 'three';
import { clamp, lerp } from '../../core/math';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';
import { START_TIME, TAIL } from './motion';
import type { Score } from './score';

/**
 * ショット: 閉じた箱と巻き鍵 → ふたが開き楽団がせり上がる → 前奏は窓の胴と前列 →
 * 1 番は赤い上着の前列 → 「おもちゃのマーチが」で後列の伴奏へ → 2 番は低く窓のピンを → 上から全員 →
 * 終わりに引いて、楽団がしまわれふたが閉じるまで。
 */
export function createCamera(score: Score) {
  const cam = new PerspectiveCamera(40, 1, 0.05, 40);
  const bar = score.timeAtBar;
  const end = score.end;
  const times = [START_TIME, -4.2, -1.6, bar(1), bar(5), bar(9), bar(13), bar(17), bar(21), bar(25), bar(29), bar(33), end + 1.2, end + TAIL];
  const azimuth = [0.32, 0.18, 0.04, -0.05, 0.1, -0.12, -0.36, -0.2, 0.16, 0.28, 0.05, -0.12, 0.0, 0.18];
  const elevation = [0.2, 0.3, 0.32, 0.24, 0.36, 0.42, 0.62, 0.5, 0.12, 0.18, 0.72, 0.45, 0.36, 0.26];
  const width = [3.0, 2.9, 2.7, 2.35, 2.1, 2.05, 2.3, 2.45, 2.1, 2.2, 2.5, 2.6, 2.8, 3.1];
  const height = [1.9, 2.3, 2.1, 1.7, 1.45, 1.45, 1.6, 1.8, 1.3, 1.5, 1.8, 1.9, 2.1, 2.0];
  const xs = [0.15, 0.05, 0.0, 0.05, 0.0, -0.1, 0.05, 0.0, 0.1, 0.0, 0.0, 0.0, 0.0, 0.05];
  const ys = [0.55, 0.85, 0.95, 0.75, 0.95, 1.0, 1.05, 0.95, 0.55, 0.8, 0.95, 0.95, 0.9, 0.6];
  const zs = [0.2, 0.0, 0.0, 0.2, 0.1, 0.0, -0.2, -0.1, 0.35, 0.2, 0.0, 0.0, 0.0, 0.2];

  return {
    cam,
    update(t: number, aspect: number, reducedMotion: boolean) {
      if (cam.aspect !== aspect) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
      const wide = landscapeness(aspect);
      const at = (values: number[], still: number) => reducedMotion ? still : splineAt(times, values, t);
      const az = at(azimuth, 0.12);
      const el = at(elevation, 0.34);
      // 縦長の画面では楽団に寄る (箱の両端は少し切れてよい)
      const w = (reducedMotion ? 2.75 : clamp(at(width, 2.75), 2.0, 3.2)) * lerp(0.74, 1, wide);
      const h = reducedMotion ? 2.1 : clamp(at(height, 2.1), 1.25, 2.4);
      const x = at(xs, 0);
      const y = at(ys, 0.9);
      const z = at(zs, 0);
      const d = fitDistance({ width: w, height: h, depth: lerp(0.9, 1.1, wide), fovDeg: cam.fov, aspect });
      cam.position.set(x + d * Math.sin(az) * Math.cos(el), y + d * Math.sin(el), z + d * Math.cos(az) * Math.cos(el));
      cam.lookAt(x, y, z);
    },
  };
}
