import { smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, midiToFrequency } from '../../core/timeline/types';
import type { Tone } from './score';

export const PITCH = 0.55;
export const PRONG_X = 0.137;
export const HALF_WIDTH = 0.029;
export const POLE = 0.061;
export const HEIGHTS = [1.82, 1.95, 2.11, 2.58];
export const WIDTH = 6.72;
export const SPACER = 0.12;
const lowest = midiToFrequency(41);
export const lengthFor = (midi: number) => 1.71 * Math.sqrt(lowest / midiToFrequency(midi));
export const rate = (midi: number) => midiToFrequency(midi) / 75;
export const position = (i: number, count: number) => (i - (count - 1) / 2) * PITCH;
export const tau = (n: Tone) => n.eighth === 132 ? 0.17 : 0.023;

export function envelope(t: number) {
  return smoothstep(0, 0.032, t) * (0.72 + 0.28 * Math.exp(-t * 4));
}

// 根元の変位と傾きがゼロ、先端で最大になる片持ち梁の曲げの近似。
export const bend = (u: number) => 0.5 * u * u * (3 - u);

export function rackLayout(wide: boolean) {
  const span = (rows: number[]) => rows.reduce((a, i) => a + HEIGHTS[i] + SPACER, -SPACER);
  const columns = wide ? [[0, 2], [1, 3]] : [[0, 1, 2, 3]];
  const height = Math.max(...columns.map(span));
  const width = (WIDTH + SPACER) * columns.length - SPACER;
  const banks: { x: number; y: number }[] = [];
  columns.forEach((rows, j) => {
    let y = span(rows) / 2;
    for (const i of rows) {
      y -= HEIGHTS[i];
      banks[i] = { x: (j ? 1 : -1) * (width - WIDTH) / 2, y };
      y -= SPACER;
    }
  });
  return { banks, height, width };
}

export function makeRanks(notes: Tone[]) {
  return HEIGHTS.map((_, voice) => {
    const part = notes.filter(n => n.voice === voice);
    const pitches = [...new Set(part.map(n => n.midi))].sort((a,b) => a - b);
    return pitches.map((midi, i) => {
      const line = part.filter(n => n.midi === midi);
      const times = line.map(n => n.time);
      const length = lengthFor(midi);
      const x = position(i, pitches.length);
      const at = (t: number) => {
        const n = line[lastIndexAtOrBefore(times, t)];
        if (!n || t >= n.release + 8 * tau(n)) return { on: false, tip: 0, lamp: 0 };
        const age = t - n.time;
        const driven = t < n.release;
        const fall = Math.exp(-Math.max(0, t - n.release) / tau(n));
        const level = envelope(age) * fall * n.velocity;
        const tip = 0.023 * length * level * Math.sin(2 * Math.PI * rate(midi) * age);
        const lamp = smoothstep(0, 0.046, age) * (driven ? 1 : fall);
        return { on: driven, tip, lamp };
      };
      return { midi, x, length, at };
    });
  });
}
