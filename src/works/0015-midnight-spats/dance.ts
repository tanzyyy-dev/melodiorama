import { clamp, smoothstep } from '../../core/math';
import { lastIndexAtOrBefore } from '../../core/timeline/types';
import type { Step } from './score';

export function choreography(notes: Step[]) {
  return Array.from({ length: 8 }, (_, shoe) => {
    const line = notes.filter((n) => n.shoe === shoe);
    const times = line.map((n) => n.time);
    const lift = line.map((n, i) => n.time - Math.min(0.36, 0.69 * (n.time - (line[i - 1]?.time ?? -1))));
    return (t: number) => {
      const i = lastIndexAtOrBefore(times, t);
      const previous = line[i];
      const next = line[i + 1];
      const progress = next ? clamp((t - lift[i + 1]) / (next.time - lift[i + 1]), 0, 1) : 0;
      const leap = progress * (1 - progress) * 4 * smoothstep(0, 0.28, progress);
      const height = next ? leap * (0.44 + 0.41 * next.velocity) : 0;
      const side = shoe % 2 ? 1 : -1;
      const pitch = previous ? clamp((previous.midi - 29) / 66, 0, 1) : 0;
      const resonance = previous
        ? previous.velocity *
          Math.exp(-(t - previous.time) * 4.9) *
          (1 - smoothstep(previous.release, previous.release + 0.13, t)) *
          (next ? 1 - smoothstep(lift[i + 1] - 0.045, lift[i + 1], t) : 1)
        : 0;
      return {
        height,
        resonance,
        pitch,
        yaw: side * (0.43 + 0.27 * leap),
        roll: side * height * 0.15,
        tilt: height * (0.45 - 0.64 * progress),
      };
    };
  });
}

export const layout = (narrow: boolean) => {
  const cols = narrow ? 2 : 4;
  const rows = 8 / cols;
  const w = 2.48;
  const h = 1.58;
  const depth = 3.12;
  const tiers = Array.from({ length: rows }, (_, i) => ({
    y: ((rows - 1) / 2 - i) * h,
    z: (i - (rows - 1) / 2) * depth,
  }));
  const marks = Array.from({ length: 8 }, (_, i) => ({
    x: ((i % cols) - (cols - 1) / 2) * w,
    ...tiers[Math.floor(i / cols)],
  }));
  return { cols, rows, w, h, depth, tiers, marks, width: w * cols + 0.54 };
};
