import { createTempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent } from '../../core/timeline/types';

/**
 * 小田島樹人《おもちゃのマーチ》— 『子供達の歌 第二集 七色鉛筆』（白眉出版社、1923）の楽譜。
 * ヘ長調 2/4、♩=120「無邪気に」。ピアノの前奏 4 小節と、反復記号で 2 回歌う 16 小節。
 * 1 単位は 8 分音符（1 小節 = 4 単位）。+ は同時に鳴らす音、r は休符。
 *
 * 声部 0: 右手（グロッケンシュピール）。前奏はピアノの右手、本体は歌の旋律と、
 *         終止の拍で右手が重ねる下の音。
 * 声部 1: 左手（メタロフォン）。1 拍目の低音と 2 拍目の和音の「ズン・チャッ」。
 */
const INTRO_RH = ['F4:2 C4:1 C4:1', 'F4:1 G4:1 A4:1 G4:1', 'D4:2 C4+E4:2', 'C4+F4:2 r:2'] as const;
const INTRO_LH = ['F2:2 F3+A3:2', 'A2:2 F3+A3:2', 'Bb2:2 G3+Bb3:2', 'F3+A3:2 F2:2'] as const;

const VERSE_RH = [
  '>F4:2 C4:1 C4:1', '>F4:2 C4:1 C4:1', 'F4:1 G4:1 A4:1 G4:1', 'C5:2 r:2',
  'C5:1 D5:1 C5:1 Bb4:1', 'A4:1 Bb4:1 A4:1 G4:1', 'F4:2 F4:2', 'E4+G4:2 r:2',
  '>F4:2 C4:1 C4:1', '>F4:2 C4:1 C4:1', 'F4:1 G4:1 A4:1 G4:1', 'C5:2 r:2',
  'C5:1 D5:1 C5:1 Bb4:1', 'A4:1 Bb4:1 A4:1 G4:1', 'D4:2 C4+E4:2', 'C4+F4:2 r:2',
] as const;
const VERSE_LH = [
  'F2:2 F3+A3:2', 'A2:2 F3+A3:2', 'C3:2 E3+G3:2', 'C3:2 F3+A3:2',
  'F3:2 A3+C4:2', 'C3:2 A3+C4:2', 'C3:2 G3+Bb3:2', 'E3:2 G3+C4:2',
  'F2:2 F3+A3:2', 'A2:2 F3+A3:2', 'C3:2 E3+G3:2', 'C3:2 F3+A3:2',
  'F3:2 A3+C4:2', 'C3:2 A3+C4:2', 'Bb2:2 G3+Bb3:2', 'F3+A3:2 F2:2',
] as const;

export const RIGHT = [...INTRO_RH, ...VERSE_RH, ...VERSE_RH];
export const LEFT = [...INTRO_LH, ...VERSE_LH, ...VERSE_LH];
export const BARS = RIGHT.length;
export const VERSE_START = [5, 21] as const;

/** 曲全体で使う音高。音板はこの数だけ用意する */
export const GLOCK_PITCHES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'Bb4', 'C5', 'D5'].map(noteNameToMidi);
export const METAL_PITCHES = ['F2', 'A2', 'Bb2', 'C3', 'E3', 'F3', 'G3', 'A3', 'Bb3', 'C4'].map(noteNameToMidi);

const BPM = 120;
/** 演奏解釈: 2 回目の最後の 2 小節だけ、終止に向けてゆるめる（固定値） */
function secondsPerEighth(step: number): number {
  const bar = Math.floor(step / 4) + 1;
  const slow = bar === BARS - 1 ? 1.05 + 0.05 * (step % 4) / 3 : bar === BARS ? 1.16 : 1;
  return 30 / BPM * slow;
}

export function buildScore() {
  const tempo = createTempoMap(BARS * 4, secondsPerEighth);
  const read = (part: readonly string[], voice: number): NoteEvent[] => part.flatMap((measure, i) => {
    let step = i * 4;
    return measure.split(' ').flatMap((token) => {
      const [written, length] = token.split(':');
      const onset = step;
      step += Number(length);
      if (written === 'r') return [];
      const accent = written.startsWith('>');
      const time = tempo.timeAt(onset);
      const duration = tempo.timeAt(step) - time;
      const beat = onset % 4 === 0 ? 1 : onset % 2 === 0 ? 0.93 : 0.86;
      const lastVerse = i + 1 >= VERSE_START[1];
      const lift = lastVerse ? 1.04 : i < 4 ? 0.9 : 1;
      return written.replace(/^>/, '').split('+').map((name, j, chord) => ({
        id: 0, time, duration, release: time + duration, midi: noteNameToMidi(name), voice, bar: i + 1,
        step: (onset - i * 4) * 2,
        velocity: Math.min(1, lift * (voice === 0
          ? (accent ? 0.9 : 0.76) * beat * (chord.length > 1 && j === 0 ? 0.78 : 1)
          : onset % 4 === 0 ? 0.74 : 0.5)),
      }));
    });
  });
  const notes = [...read(RIGHT, 0), ...read(LEFT, 1)]
    .sort((a, b) => a.time - b.time || a.voice - b.voice || a.midi - b.midi)
    .map((note, id) => ({ ...note, id }));
  return {
    notes,
    timeAtBar: (n: number) => tempo.timeAt((n - 1) * 4),
    /** 音楽時刻 → 8 分音符単位の位置 */
    stepAt: (t: number) => tempo.stepAt(t),
    secondsPerEighth: (step: number) => secondsPerEighth(Math.min(BARS * 4 - 1, Math.max(0, Math.floor(step)))),
    end: tempo.timeAt(BARS * 4),
  };
}
export type Score = ReturnType<typeof buildScore>;
