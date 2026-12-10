import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import { fitDistance, splineAt } from '../../core/render/framing';
import { lastIndexAtOrBefore } from '../../core/timeline/types';
import type { Pipe } from './organ';

export class CameraRig {
  readonly camera = new PerspectiveCamera(36, 1, 0.035, 42);
  private readonly target = new Vector3();
  private readonly times: number[];

  constructor(private readonly pipes: readonly Pipe[], sections: readonly number[], end: number) {
    this.times = [-4, -1.8, 3, sections[1], sections[2], sections[3], sections[4], sections[5],
      sections[6], sections[7], sections[8], sections[9], end - 2.4, end + 3.1];
  }

  update(t: number, aspect: number, reducedMotion: boolean) {
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    const orbit = reducedMotion ? 0.10 : splineAt(this.times,
      [0.15, 0.25, 0.13, -0.23, -0.35, 0.26, 0.35, -0.24, -0.16, 0.19, 0.31, -0.16, 0.06, 0.12], t);
    const elevation = reducedMotion ? 0.12 : splineAt(this.times,
      [0.11, 0.04, 0.19, 0.24, 0.15, 0.23, 0.32, 0.12, 0.18, 0.22, 0.10, 0.20, 0.14, 0.12], t);
    const detail = reducedMotion ? 0 : clamp(splineAt(this.times,
      [0, 0.82, 0.50, 0.66, 0.14, 0.78, 0.64, 0.21, 0.64, 0.54, 0.25, 0.63, 0.10, 0], t), 0, 1);
    let x = 0;
    let y = 0;
    let total = 0;
    if (!reducedMotion && detail > 0) {
      const center = t + 0.16;
      const radius = 0.62 * 3;
      for (const pipe of this.pipes) {
        const first = lastIndexAtOrBefore(pipe.starts, center - radius) + 1;
        for (let i = first; i < pipe.notes.length && pipe.starts[i] <= center + radius; i++) {
          const note = pipe.notes[i];
          const delta = (note.time - center) / 0.62;
          const weight = Math.exp(-0.5 * delta * delta) * note.velocity;
          x += pipe.x * weight;
          y += pipe.y * weight;
          total += weight;
        }
      }
    }
    const pump = smoothstep(-3.9, -2, t) * (1 - smoothstep(-1.55, 2.2, t));
    this.target.set(
      total > 0 ? (x / total) * detail * 0.58 : 0,
      lerp(1.73, total > 0 ? lerp(y / total, 0.93, pump) : lerp(1.73, 0.93, pump), detail),
      0.11,
    );
    const distance = fitDistance({
      width: lerp(4.02, 2.62, detail), height: lerp(3.98, 2.10, detail), depth: 0.80,
      fovDeg: this.camera.fov, aspect,
    });
    this.camera.position.set(
      this.target.x + distance * Math.sin(orbit) * Math.cos(elevation),
      this.target.y + distance * Math.sin(elevation),
      this.target.z + distance * Math.cos(orbit) * Math.cos(elevation),
    );
    this.camera.lookAt(this.target);
  }
}
