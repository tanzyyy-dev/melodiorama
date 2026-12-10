import { createTempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent } from '../../core/timeline/types';

// 『箏曲集』（1888）第2曲「櫻」22–23コマ。1 単位は 8 分音符。
// ~ は直前の音と同じ弓に置くスラーの終点。+ は同時に弾く箏の絃。
const MELODY = [
  'A4:2 A4:2 B4:4', 'A4:2 A4:2 B4:4',
  'A4:2 B4:2 C5:2 B4:2', 'A4:2 B4:1 ~A4:1 F4:4',
  'E4:2 C4:2 E4:2 F4:2', 'E4:2 E4:1 ~C4:1 B3:4',
  'A4:2 B4:2 C5:2 B4:2', 'A4:2 B4:1 ~A4:1 F4:4',
  'E4:2 C4:2 E4:2 F4:2', 'E4:2 E4:1 ~C4:1 B3:4',
  'A4:2 A4:2 B4:4', 'A4:2 A4:2 B4:4',
  'r:2 E4:2 F4:4', 'B4:1 ~A4:1 F4:2 E4:4',
  'r:8', 'r:8', 'r:8', 'r:8',
] as const;

const KOTO = [
  'A4:2 A4:2 B4:4', 'A4:2 A4:2 B4:4',
  'A4:2 B4:2 C5:2 B4:2', 'A4:2 B4:1 A4:1 F4:4',
  'E4:2 C4:2 E4:2 F4:2', 'E4:2 E4:1 C4:1 B3:4',
  'A5:2 B5:2 C6:2 B5:2', 'A5:2 B5:1 A5:1 F5:4',
  'E5:2 C5:2 E5:2 F5:2', 'E5:2 E5:1 C5:1 B4:4',
  'A4:2 A4:2 B4:4', 'A4:2 A4:2 B4:4',
  'D5:2 E5:2 F5:4', 'B5:1 A5:1 F5:2 E5:4',
  'E4+F4:2 E5:2 E4+F4:2 E5:2', 'E4+F4:1 E4+F4:1 E5:1 C5:1 B4:2 A4:2',
  'B4:2 B4:1 A4:1 F4:4', 'E3+E4:4 r:4',
] as const;

// 校訂譜の直接引用ではなく、原譜の箏パートを鳴らすための替え調弦。
// 原譜の平調子表にない D5 は、曲中で使わない A3 の位置に専用の絃を立てる。
export const KOTO_TUNING = ['E3', 'B3', 'C4', 'E4', 'F4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'A5', 'B5']
  .map(noteNameToMidi);

export interface BowNote extends NoteEvent {
  readonly slur: boolean;
}

const BAR_LEVELS = [0.73, 0.69, 0.76, 0.68, 0.69, 0.60, 0.78, 0.73, 0.73, 0.62, 0.74, 0.71, 0.63, 0.57, 0.71, 0.67, 0.59, 0.53];
const BAR_BPMS = [68, 68, 69, 64, 68, 63, 69, 66, 68, 63, 68, 66, 63, 58, 67, 66, 62, 53];

export function buildScore() {
  const tempo = createTempoMap(MELODY.length * 8, (step) => 30 / BAR_BPMS[Math.floor(step / 8)]);
  const read = (part: readonly string[], voice: number): BowNote[] => part.flatMap((measure, i) => {
    let step = i * 8;
    return measure.split(' ').flatMap((token) => {
      const [pitch, length] = token.split(':');
      const onset = step;
      step += Number(length);
      if (pitch === 'r') return [];
      const time = tempo.timeAt(onset);
      const duration = tempo.timeAt(step) - time;
      const slur = pitch.startsWith('~');
      const restBeforeNext = Math.min(0.145, duration * 0.30);
      return pitch.replace(/^~/, '').split('+').map((name) => ({
        id: 0, time, duration, midi: noteNameToMidi(name), voice, bar: i + 1, step: (onset - i * 8) * 2, slur,
        release: time + (voice === 0 ? duration - restBeforeNext : duration),
        velocity: BAR_LEVELS[i] * (voice === 0 ? (slur ? 0.87 : 1) : i < 14 ? 0.71 : 0.92) *
          (onset % 2 === 0 ? 1 : 0.88),
      }));
    });
  });
  const notes = [...read(MELODY, 0), ...read(KOTO, 1)]
    .sort((a, b) => a.time - b.time || a.voice - b.voice || a.midi - b.midi).map((note, id) => ({ ...note, id }));
  return { notes, timeAtBar: (n: number) => tempo.timeAt((n - 1) * 8), end: tempo.timeAt(MELODY.length * 8) };
}
