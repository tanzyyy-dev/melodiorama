import { PerspectiveCamera } from 'three';
import { fitDistance, splineAt } from '../../core/render/framing';
import { clamp } from '../../core/math';
import { START_TIME } from './motion';
import type { buildScore } from './score';

export function createCamera(score: ReturnType<typeof buildScore>) {
  const camera = new PerspectiveCamera(34, 1, 0.03, 78);
  const b = score.timeAtBar;
  const times = [START_TIME, -1.0, b(9), b(18), b(28), b(34), b(49), b(59), b(71), b(84), b(88), score.end + 5];
  const width = [5.74, 5.11, 4.71, 4.97, 4.80, 5.12, 5.63, 6.38, 7.40, 4.98, 7.46, 5.90];
  const height = [5.80, 5.46, 4.98, 5.39, 5.09, 5.32, 6.15, 6.30, 6.65, 5.43, 6.88, 5.89];
  const azimuth = [0.16, -0.16, -0.28, -0.08, 0.23, 0.35, 0.22, -0.13, -0.29, -0.18, 0.16, 0.25];
  const elevation = [0.15, 0.08, 0.06, 0.22, 0.29, 0.32, 0.25, 0.15, 0.09, 0.10, 0.18, 0.14];
  const targets = [-0.30, -0.06, -0.20, -0.42, -0.26, -0.21, -0.23, -0.17, -0.02, -0.13, -0.10, -0.29];

  return {
    camera,
    update(t: number, aspect: number, reducedMotion: boolean) {
      if (camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      const az = reducedMotion ? 0.10 : splineAt(times, azimuth, t);
      const el = reducedMotion ? 0.14 : splineAt(times, elevation, t);
      const y = reducedMotion ? -0.21 : splineAt(times, targets, t);
      const w = reducedMotion ? 7.38 : clamp(splineAt(times, width, t), 4.66, 7.53);
      const h = reducedMotion ? 6.49 : clamp(splineAt(times, height, t), 4.91, 6.99);
      const d = fitDistance({ width: w, height: h, depth: 0.95, fovDeg: camera.fov, aspect });
      camera.position.set(d * Math.cos(el) * Math.sin(az), y + d * Math.sin(el), d * Math.cos(el) * Math.cos(az));
      camera.lookAt(0, y, 0.02);
    },
  };
}
