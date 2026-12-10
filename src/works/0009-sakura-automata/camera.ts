import { PerspectiveCamera } from 'three';
import { clamp, lerp } from '../../core/math';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';
import { START_TIME, TAIL } from './motion';
import type { buildScore } from './score';

export function createCamera(score: ReturnType<typeof buildScore>) {
  const cam = new PerspectiveCamera(38, 1, 0.035, 56);
  const bar = score.timeAtBar;
  const times = [START_TIME, -0.7, bar(3), bar(5), bar(7), bar(10), bar(13), bar(15), bar(17), score.end + TAIL];
  const azimuth = [0.15, -0.19, -0.27, -0.18, 0.07, 0.28, 0.24, 0.33, 0.23, 0.13];
  const elevation = [0.13, 0.12, 0.09, 0.16, 0.27, 0.34, 0.19, 0.48, 0.43, 0.15];
  const width = [3.97, 3.46, 3.20, 3.39, 3.86, 3.74, 3.48, 3.20, 3.23, 4.10];
  const height = [3.60, 3.38, 3.08, 3.31, 3.54, 3.40, 3.22, 2.73, 2.61, 3.86];
  const xs = [0.01, -0.29, -0.33, -0.25, -0.13, 0.13, -0.10, 0.29, 0.36, 0.01];
  const ys = [1.15, 0.94, 1.20, 1.31, 1.27, 1.18, 1.23, 0.83, 0.68, 1.20];

  return {
    cam,
    update(t: number, aspect: number, reducedMotion: boolean) {
      const wide = landscapeness(aspect);
      if (cam.aspect !== aspect) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
      const az = reducedMotion ? 0.13 : splineAt(times, azimuth, t);
      const el = reducedMotion ? 0.23 : splineAt(times, elevation, t);
      const x = reducedMotion ? 0 : splineAt(times, xs, t);
      const y = reducedMotion ? 1.09 : splineAt(times, ys, t);
      const w = reducedMotion ? 4.06 : clamp(splineAt(times, width, t), 3.10, 4.16);
      const h = reducedMotion ? 3.75 : clamp(splineAt(times, height, t), 2.65, 3.99);
      const d = fitDistance({ width: w, height: h, depth: lerp(0.85, 1.02, wide), fovDeg: cam.fov, aspect });
      cam.position.set(x + d * Math.sin(az) * Math.cos(el), y + d * Math.sin(el), d * Math.cos(az) * Math.cos(el));
      cam.lookAt(x, y, 0);
    },
  };
}
