import { createTempoMap } from '../../core/timeline/tempo';
import type { NoteEvent } from '../../core/timeline/types';

// Mutopia-2016/10/28-468, Magnus Lewis-Smith (Public Domain).
// 1 行 = 1 小節。四分音符を 12 分割。旋律は [位置, 音高] の列、
// 和音は [繰り返す八分音符の数, 低い順の音高...]。空の和音は休符。
type Measure = [number[], ...number[][]];
const grace = 36 - 44 / 32;
const bars: Measure[] = [
  [[36,59, 45,71]],
  [[0,71, 36,72], [8,55,59,64]],
  [[0,71, 36,72], [4,54,57,64], [4,54,57,63]],
  [[0,71, 36,72], [4,53,57,63], [2,53,57,62], [2,53,56,62]],
  [[0,71, 36,70], [4,52,56,62], [2,52,55,62], [2,52,55,61]],
  [[0,69, 36,71], [4,52,55,60], [4,52,54,60]],
  [[0,69, 36,71], [4,52,54,60], [4,51,54,60]],
  [[0,69, 36,71, 45,69], [8,50,54,60]],
  [[0,69, 36,68], [4,50,53,60], [4,50,53,59]],
  [[12,69, 18,71, 24,74, 30,72, 36,64, 42,69], [2,48,52,59], [6,48,52,57]],
  [[0,66, 36,69], [2,47,52,57], [2,47,51,57], [4,48,52,57]],
  [[0,66, grace,71, 36,69], [4,47,51,57], [4,48,52,57]],
  [[0,67, 6,66, 12,60, 18,59, 24,63, 30,66, 36,74, 40,72, 44,71], [1,47,51,57]],
  [[0,71, 36,72], [8,55,59,64]],
  [[0,71, 36,72], [4,54,57,64], [4,53,57,63]],
  [[0,71, 36,72], [2,53,56,63], [2,53,56,62], [4,52,56,62]],
  [[0,71, 9,70, 12,70, 24,81, 36,78, 45,76], [2,52,55,62], [2,52,55,61], [2,49,52,58], [2,48,52,57]],
  [[0,76, 6,75, 12,84, 18,75, 24,75, 30,76, 36,79, 42,71], [1,35,47], [3,57,60,66,69], [1,55,59,63,66], [3,55,59,64]],
  [[0,74, 6,72, 12,76, 16,64, 20,69, 24,66, 42,69], [2,57,60,64], [1,45], [1,52,54,60], [2,47,52,59], [2,48,52,57]],
  [[0,66, grace,71, 36,69], [4,47,52,59], [4,48,52,57]],
  [[0,66, 45,64], [4,47,52,59], [2,47,51,59], [2,47,51,57]],
  [[0,64, 36,66], [4,48,55], [2,48,58], [2,48,52,57]],
  [[0,64, 36,66], [2,47,52,57], [2,47,52,56], [4,47,52,55]],
  [[0,64], [1,46,48,55]],
  [[0,64, 24,63], [1,35,47,52,54,59], [1,35,42,47,51,54,59]],
  [[0,64], [1,28,40,52,55,59]],
];

const bpm = [51,55,56,55,54,54,55,54,51,56,53,51,55,54,55,56,60,63,55,52,50,48,45,38,42,36];
const expression = [.61,.64,.66,.69,.68,.65,.61,.62,.67,.78,.69,.65,.76,.59,.63,.71,.84,.98,.81,.62,.59,.54,.46,.39,.38,.36];

export function buildScore() {
  const tempo = createTempoMap(101 * 12, (i) => {
    const bar = Math.floor((i + 36) / 48);
    const offset = (i + 36) % 48;
    const breath = bar === 23 && offset >= 24 ? 1.25 : 1 + 0.04 * Math.cos(offset * Math.PI / 24);
    return 5 * breath / bpm[bar];
  });
  const time = (bar: number, pos = 0) => tempo.timeAt(bar * 48 - 36 + pos);
  const notes: NoteEvent[] = [];
  bars.forEach(([melody, ...chords], bar) => {
    function add(voice: number, pos: number, midi: number, until: number) {
      const start = time(bar, pos);
      const duration = time(bar, until) - start;
      const weight = voice === 0 ? (pos === grace ? 0.55 : 1)
        : (bar >= 24 ? 0.74 : 0.57) * (pos % 24 === 0 ? 1.09 : pos % 12 === 0 ? 1 : 0.91);
      const velocity = expression[bar] * weight;
      const release = start + duration * (voice && bar < 23 ? 0.89 : 0.99);
      notes.push({ id: 0, time: start, duration, release, bar, voice, midi, velocity, step: pos / 3 });
    }
    for (let i = 0; i < melody.length; i += 2) {
      // 8 → 9 のタイ。23 は後半がフェルマータ休符。
      add(0, melody[i], melody[i + 1], melody[i + 2] ?? (bar === 8 ? 60 : bar === 23 ? 24 : 48));
    }
    const length = bar === 12 ? 12 : bar === 25 ? 48 : bar >= 23 ? 24 : 6;
    let pos = 0;
    for (const [count, ...pitches] of chords) {
      for (let n = 0; n < count; n++, pos += length) {
        pitches.forEach((midi, j) => add(j + 1, pos, midi, pos + length));
      }
    }
  });
  notes.sort((a, b) => a.time - b.time);
  return { notes: notes.map((n, id) => ({ ...n, id })), time, end: time(26) };
}
