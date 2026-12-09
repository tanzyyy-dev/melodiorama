/**
 * 演奏タイムラインの基本型。
 * 時刻はすべて「音楽時刻」(秒) で表し、最初の発音を 0 とする。
 * 映像・音声はこの値だけを基準に計算する。
 */
export interface NoteEvent {
  /** タイムライン内で一意な連番 */
  readonly id: number;
  /** 発音時刻 (秒) */
  readonly time: number;
  /** MIDI ノート番号 (60 = C4) */
  readonly midi: number;
  /** 楽譜上の音価 (秒) */
  readonly duration: number;
  /** 発音を止める (ダンパーがかかる) 時刻 (秒) */
  readonly release: number;
  /** 強さ 0..1 */
  readonly velocity: number;
  /** 作品が定義する声部番号 */
  readonly voice: number;
  /** 小節番号 (1 始まり) */
  readonly bar: number;
  /** 小節内の 16 分音符位置 (0 始まり) */
  readonly step: number;
}

export interface Timeline {
  readonly notes: readonly NoteEvent[];
  /** 最後の発音時刻 */
  readonly lastNoteTime: number;
}

/** MIDI ノート番号 → 周波数 (A4 = 440Hz, 平均律) */
export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const NOTE_OFFSETS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C4", "F#3", "Bb2" などの音名を MIDI ノート番号に変換する */
export function noteNameToMidi(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Invalid note name: ${name}`);
  const [, letter, accidental, octave] = m;
  let n = NOTE_OFFSETS[letter] + (Number(octave) + 1) * 12;
  if (accidental === '#') n += 1;
  if (accidental === 'b') n -= 1;
  return n;
}

/** 二分探索: 条件 time <= t を満たす最後の要素の添字 (なければ -1) */
export function lastIndexAtOrBefore(times: ArrayLike<number>, t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
