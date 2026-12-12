import { smoothstep } from '../../core/math';
import { createTempoMap } from '../../core/timeline/tempo';
import type { NoteEvent } from '../../core/timeline/types';
import { parts } from './notes';

const dynamics = [
  0.76, 0.81, 0.87, 0.79, 0.72, 0.84, 0.7, 0.74, 0.8, 0.85, 0.89, 0.79, 0.75, 0.82, 0.66, 0.71, 0.76, 0.81, 0.85,
  0.92, 0.84, 0.73,
];

export function buildScore() {
  const tempo = createTempoMap(22 * 32, (i) => {
    const b = i / 32;
    const breath = [6, 14].some((end) => b < end && b > end - 0.25);
    const bpm =
      82 +
      4 * smoothstep(6, 10, b) -
      6 * smoothstep(12, 14, b) +
      6 * smoothstep(15, 19, b) -
      33 * smoothstep(20, 21, b);
    return (60 / (8 * bpm)) * (breath ? 1.09 : 1);
  });
  const at = (i: number) => tempo.timeAt(i) - tempo.timeAt(2);
  const notes: NoteEvent[] = [];
  parts.forEach((part, voice) =>
    part.forEach((line, b) => {
      line.split(' ').forEach((token, index) => {
        const [pos, midi, length] = token.split(':').map(Number);
        const i = b * 32 + pos;
        const chord = b === 21;
        const time = at(i) + (chord ? (index + (voice ? 0 : 2)) * 0.082 : 0);
        const duration = at(i + length) - time;
        const weight = pos % 8 === 0 ? 1.04 : pos % 4 === 0 ? 0.96 : 0.87;
        notes.push({
          time,
          duration,
          midi,
          voice,
          bar: b + 1,
          step: pos / 2,
          id: notes.length,
          velocity: dynamics[b] * weight * (chord ? 0.78 : 1),
          release: time + duration * (length <= 2 ? 0.94 : 0.87),
        });
      });
    }),
  );
  notes.sort((a, b) => a.time - b.time);
  return { notes, final: notes[notes.length - 1].time, bar: (n: number) => at(32 * (n - 1)) };
}
