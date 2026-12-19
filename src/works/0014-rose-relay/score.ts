import { createTempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent } from '../../core/timeline/types';
import { smoothstep } from '../../core/math';

// Musae Sioniae VI, 53 (1609), Mutopia-2007/12/08-1175, Public Domain.
// SATB。末尾は八分音符の個数。休符は -。前半は4声とも同じ記譜が二度。
const parts = [
  [
    'C5:4 C5:2 C5:2 D5:2 C5:2 C5:4 A4:4 Bb4:4 A4:2 G4:4 F4:4 E4:2 F4:4',
    '-:2 A4:2 G4:2 E4:2 F4:2 D4:2 C4:4 -:2 C5:2 C5:2 C5:2 D5:2 C5:2 C5:4 A4:4 Bb4:4 A4:2 G4:4 F4:4 E4:2 F4:8',
  ],
  [
    'A4:4 A4:2 F4:2 F4:2 F4:2 E4:4 D4:4 D4:4 C4:2 C4:2 D4:3 A3:1 C4:2 C4:2 C4:4',
    '-:2 F4:2 D4:2 C4:2 C4:2 B3:2 C4:1 D4:1 E4:2 -:2 E4:2 G4:2 F4:2 F4:2 F4:2 E4:4 D4:4 D4:4 F4:2 D4:2 E4:2 F4:2 G4:2 C4:2 C4:8',
  ],
  [
    'C4:4 C4:2 A3:2 Bb3:2 A3:2 G3:4 F3:4 F3:4 A3:2 C4:2 Bb3:2 A3:4 G3:2 A3:4',
    '-:2 C4:2 Bb3:2 A3:2 A3:2 G3:2 G3:4 -:2 G3:2 G3:2 A3:2 Bb3:2 A3:2 G3:4 F#3:4 G3:4 C4:2 Bb3:2 A3:4 G3:4 A3:8',
  ],
  [
    'F3:4 F3:2 F3:2 Bb3:2 F3:2 C3:4 D3:4 Bb2:4 F3:2 E3:2 D3:4 C3:4 F2:4',
    '-:2 F3:2 G3:2 A3:2 F3:2 G3:2 C3:4 -:2 C3:2 E3:2 F3:2 Bb2:2 F3:2 C3:4 D3:4 G2:4 A2:2 Bb2:2 C3:4 C3:4 F2:8',
  ],
];

export interface Tone extends NoteEvent {
  readonly eighth: number;
  readonly length: number;
}

export function buildScore() {
  const tempo = createTempoMap(140, (i) => {
    const pulse = i < 40 ? 68 : i < 80 ? 65 : i < 98 ? 71 : 66;
    const ending = 1 + 0.23 * smoothstep(122, 133, i);
    return 30 / pulse * ending * (i === 39 || i === 79 || i === 97 ? 1.28 : 1);
  });
  const notes: Tone[] = [];
  parts.forEach(([a, b], voice) => {
    let i = 0;
    for (const token of [a, a, b].join(' ').split(' ')) {
      const [pitch, value] = token.split(':');
      const length = Number(value);
      if (pitch !== '-') {
        const time = tempo.timeAt(i);
        const duration = tempo.timeAt(i + length) - time;
        const release = time + duration - (i === 132 ? 0 : Math.min(0.105, 0.17 * duration));
        const arch = i < 80 ? Math.sin(Math.PI * (i % 40) / 40) : Math.sin(Math.PI * (i - 80) / 60);
        const dynamic = (i < 40 ? 0.69 : i < 80 ? 0.57 : 0.73) + 0.17 * arch;
        notes.push({
          id: 0, voice, time, duration, release, eighth: i, length, midi: noteNameToMidi(pitch),
          velocity: dynamic * [1, 0.73, 0.76, 0.88][voice] * (length === 1 ? 0.82 : 1),
          bar: Math.floor((i + 4) / 8), step: ((i + 4) % 8) * 2,
        });
      }
      i += length;
    }
    if (i !== 140) throw new Error('Incomplete vocal line');
  });
  notes.sort((x, y) => x.time - y.time);
  return { notes: notes.map((n, id) => ({ ...n, id })), time: tempo.timeAt, end: tempo.timeAt(140) };
}
