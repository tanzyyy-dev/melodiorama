import { lerp, smoothstep } from '../../core/math';
import { createTempoMap } from '../../core/timeline/tempo';
import type { NoteEvent } from '../../core/timeline/types';
import { BAR_COUNT, LOWER, PPQ, UPPER } from './score-data';

function musicalStrength(bar: number): number {
  if (bar < 2) return 0.50;
  if (bar < 34) return lerp(0.27, 0.43, smoothstep(2, 33, bar));
  if (bar < 50) return lerp(0.43, 0.87, smoothstep(34, 50, bar));
  if (bar < 74) return lerp(0.87, 0.99, smoothstep(50, 73, bar));
  if (bar < 84) return 0.81;
  if (bar < 87) return lerp(0.39, 0.73, smoothstep(84, 86, bar));
  return lerp(0.73, 1, smoothstep(87, 88, bar));
}

export function buildScore() {
  const tempo = createTempoMap(BAR_COUNT * 16, (step) => {
    const beat = step / 4;
    if (beat < 4) return 60 / 138 / 4 + 0.58 / 16; // 冒頭のフェルマータ
    const bpm = beat < 196 ? 138 : lerp(154, 198, smoothstep(228, 348, beat));
    return 60 / bpm / 4;
  });
  const timeAtBar = (bar: number) => tempo.timeAt((bar - 1) * 16);
  const timeOf = (tick: number) => tempo.timeAt(tick * 4 / PPQ);
  const notes: NoteEvent[] = [UPPER, LOWER].flatMap((part, voice) => part.flatMap((measure, index) =>
    measure.split(' ').filter(Boolean).flatMap((chord) => {
      const [offset, length, strength, pitches] = chord.split(':');
      const tick = index * 4 * PPQ + Number(offset);
      const time = timeOf(tick);
      const duration = timeOf(tick + Number(length)) - time;
      const bar = index + 1;
      const accent = lerp(0.82, 1, smoothstep(60, 101, Number(strength)));
      return pitches.split('+').map((midi) => ({
        id: 0, time, duration, midi: Number(midi), release: time + duration,
        voice, bar, step: Number(offset) * 4 / PPQ,
        velocity: musicalStrength(bar + Number(offset) / (4 * PPQ)) * accent * (voice === 0 ? 1 : 0.81),
      }));
    }))).sort((a, b) => a.time - b.time || a.midi - b.midi).map((note, id) => ({ ...note, id }));
  return { notes, timeAtBar, end: timeAtBar(BAR_COUNT + 1) };
}
