import { lerp, smoothstep } from '../../core/math';
import type { NoteEvent } from '../../core/timeline/types';
import { lastIndexAtOrBefore } from '../../core/timeline/types';
import { light } from './instrument';

export const PEARL_RADIUS = 0.119;
export const THROAT = 0.12;
export const size = [1.23, 0.71, 0.65, 0.68, 0.49, 0.47, 0.38];
const reference = [71, 52, 55, 61, 54, 57, 59];

export function voiceMotion(notes: NoteEvent[], voice: number) {
  const line = notes.filter((n) => n.voice === voice);
  const times = line.map((n) => n.time);
  return (t: number) => {
    const i = lastIndexAtOrBefore(times, t);
    const prev = line[i], next = line[i + 1];
    // 次の音に向かって急がず移動。長い休みは次の吸気まで同じ音高に留まる。
    const landing = next ? smoothstep(Math.max(prev?.time ?? -4, next.time - 1.6), next.time, t) : 0;
    const pitch = lerp(prev?.midi ?? reference[voice], next?.midi ?? reference[voice], landing);
    const dt = prev && next ? (next.time - prev.time) / 2 : 1;
    const gather = next ? smoothstep(next.time - Math.min(dt, 0.32), next.time, t) : 0;
    const relax = prev ? 1 - smoothstep(prev.time, prev.time + Math.min(dt, 0.39), t) : 0;
    const squeeze = gather + relax;
    const pearl = THROAT - PEARL_RADIUS - 0.52 * (1 - squeeze);
    let glow = 0;
    for (let j = i; j >= 0 && line[j].release + 1.52 > t; j--) glow += light(line[j], t);
    const wake = smoothstep(times[0] - 3, times[0], t);
    const height = (pitch - reference[voice]) * (voice ? 0.042 : 0.055);
    return { squeeze, pearl, glow, pitch, height, wake };
  };
}

export function layout(voice: number, wide: number) {
  const x = [0, -1.77, 0, 1.77, -1.06, 1.06, 0][voice];
  const y = [1.58, -0.16, -0.99, -0.16, -2.01, -2.01, -2.68][voice];
  return {
    x: x * (1 + wide * 0.78),
    y: y * (1 - wide * 0.2),
    z: [0.36, 0.1, 0.61, -0.28, -0.85, -1.05, -0.15][voice],
  };
}
