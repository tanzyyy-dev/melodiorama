import { createTempoMap, type TempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent, type Timeline } from '../../core/timeline/types';

/**
 * Robert Schumann: Kinderszenen Op. 15 No. 7「Träumerei」(1838)
 *
 * 音符は Mutopia Project の LilyPond 版 (Ying-Chun Liu 植字、底本「Leichte Stücke」1900 年、
 * 植字者によりパブリックドメインに置かれたもの) と、同じ版の MIDI から書き写したもの。
 * MIDI では同じ高さの音が 1 つにまとめられている箇所 (旋律と内声が同じ音になる所) や、
 * 装飾音の位置を LilyPond の楽譜に合わせて直した (tests/glass-reverie-score.test.ts で検算)。
 *
 * 書式: 1 小節 (4/4) を 16 分音符 16 単位とし、「位置:音名:長さ」を空白で並べる。
 * 先頭の * は旋律 (右手の上声) の音。0 番目は弱起の 4 分音符。
 * 装飾音 (前打音) は拍の直前に 1/2・1/4 単位で置く。
 */
export const UNITS_PER_BAR = 16;

export const SOURCE_BARS: readonly string[] = [
  /*  0 */ '*0:C4:4',
  /*  1 */ '0:F2:20 *0:F4:10 4:A3:16 4:C3:16 4:C4:12 4:F3:12 *10:E4:2 *12:F4:2 *14:A4:2',
  /*  2 */ '*0:C5:2 *2:F5:2 3.5:Bb2:0.5 3.75:F3:12.25 4:D4:8 4:F4:16 *4:F5:8 12:C4:2 *12:E5:2 14:Bb3:2 *14:D5:2',
  /*  3 */ '0:A3:4 0:C3:4 *0:C5:2 *2:F5:2 4:Bb3:2 4:C3:8 4:E4:8 *4:G4:2 6:A3:2 *6:A4:2 *8:Bb4:2 8:G3:4 *10:D5:2 12:A2:2 12:C4:8 12:F3:2 *12:F4:2 14:C3:2 *14:E4:2 14:G3:2 *14:G4:2',
  /*  4 */ '0:A3:4 *0:A4:2 0:F3:4 *0:F4:2 *2:C5:2 4:C3:2 4:C4:8 *4:E4:8 4:G3:8 *4:G4:8 6:D3:2 8:C3:2 10:Bb2:2 *12:C4:4 12:G2:2 14:A2:2',
  /*  5 */ '0:F2:20 *0:F4:10 4:A3:16 4:C3:16 4:C4:12 4:F3:12 *10:E4:2 *12:F4:2 *14:A4:2',
  /*  6 */ '*0:C5:2 *2:A5:2 3.5:C#3:0.5 3.75:A3:18.25 4:A4:18 *4:A5:6 4:E4:12 4:G4:12 *10:G5:2 *12:F5:2 *14:E5:2',
  /*  7 */ '0:D3:6 0:D4:6 *0:F5:2 *2:A5:2 *4:D5:2 6:Ab4:2 6:C4:8 6:F3:2 *6:F5:2 *8:E5:6 8:G3:6 8:G4:2 10:C5:2 12:E4:2 14:A3:2 14:C4:2 *14:Eb5:2 14:F#4:2',
  /*  8 */ '0:B3:2 *0:D5:4 0:F4:8 0:G3:8 2:G4:2 4:A3:2 *4:E5:4 6:B3:2 8:C3:2 8:C4:2 *8:C5:4 8:E4:4 10:D3:2 12:Bb2:2 *14:C4:2 14:G2:2',
  /*  9 */ '0:F2:16 *0:F4:10 4:A3:12 4:C3:12 4:C4:12 4:F3:12 *10:E4:2 *12:F4:2 *14:A4:2',
  /* 10 */ '*0:C5:2 2:Bb4:2 2:C3:2 *2:Eb5:2 2:G3:2 4:A4:8 4:D3:10 *4:Eb5:8 4:F#3:2 6:A3:2 8:D4:14 10:F#4:2 12:A4:4 *12:D5:2 *14:C5:2 14:F#3:2',
  /* 11 */ '*0:Bb4:2 0:G3:6 0:G4:6 *2:D5:2 *4:G4:2 *6:A4:2 6:C3:2 6:Eb4:2 6:F#3:2 *8:Bb4:6 8:D3:6 8:D4:2 8:G3:6 10:G4:2 12:Bb3:2 *14:A4:2 14:C4:2 14:Eb3:2',
  /* 12 */ '0:Bb3:2 0:D3:6 *0:G4:6 2:D4:2 4:G3:2 6:A3:4 6:C4:2 6:D3:4 *6:D4:6 8:Bb3:4 10:G3:2 12:G2:2 14:A2:2 *14:F4:2',
  /* 13 */ '0:Bb1:4 *0:Bb4:10 4:Bb3:12 4:D4:12 4:F3:12 4:F4:12 *10:A4:2 *12:Bb4:2 *14:D5:2',
  /* 14 */ '*0:F5:4 *2:Bb5:2 2:D4:2 2:G3:2 4:A3:10 *4:Bb5:8 4:C#4:2 4:E5:8 6:E4:2 8:A4:14 10:C#5:2 *12:A5:2 12:E5:4 14:C#4:2 *14:G5:2',
  /* 15 */ '0:D4:6 0:D5:6 *0:F5:2 *2:A5:2 *4:D5:2 6:Bb4:2 6:C#4:2 *6:E5:2 6:G3:2 8:A3:6 8:A4:2 8:D4:6 *8:F5:6 10:D5:2 12:F4:2 14:Bb3:2 *14:E5:2 14:G4:2',
  /* 16 */ '0:A3:10 *0:D5:6 0:F4:2 2:A4:2 4:D4:2 *6:A4:6 6:C#4:2 6:E4:2 6:G4:2 8:D4:4 8:F4:4 10:Bb3:4 12:C4:2 12:E4:4 *12:G4:4 14:C3:2 15.5:C4:0.5',
  /* 17 */ '0:F2:20 *0:F4:10 4:A3:16 4:C3:16 4:C4:12 4:F3:12 *10:E4:2 *12:F4:2 *14:A4:2',
  /* 18 */ '*0:C5:2 *2:F5:2 3.5:Bb2:0.5 3.75:F3:12.25 4:D4:8 4:F4:16 *4:F5:8 12:C4:2 *12:E5:2 14:Bb3:2 *14:D5:2',
  /* 19 */ '0:A3:4 0:C3:4 *0:C5:2 *2:F5:2 4:Bb3:2 4:C3:8 4:E4:8 *4:G4:2 6:A3:2 *6:A4:2 *8:Bb4:2 8:G3:4 *10:D5:2 12:A2:2 12:C4:8 12:F3:2 *12:F4:2 14:C3:2 *14:E4:2 14:G3:2 *14:G4:2',
  /* 20 */ '0:A3:4 *0:A4:2 0:F3:4 *0:F4:2 *2:C5:2 4:C3:2 4:C4:8 *4:E4:8 4:G3:8 *4:G4:8 6:D3:2 8:C3:2 10:Bb2:2 *12:C4:4 12:G2:2 14:A2:2',
  /* 21 */ '0:F2:20 *0:F4:10 4:A3:16 4:C3:16 4:C4:12 4:F3:12 *10:E4:2 *12:F4:2 *14:A4:2',
  /* 22 */ '*0:C5:2 *2:A5:2 *4:A5:6 4:B2:12 4:B3:12 4:D5:12 4:F4:16 4:G2:12 4:G4:12 *10:G5:2 *12:F5:2 *14:D5:2',
  /* 23 */ '0:A3:4 0:C3:4 0:C4:4 *0:C5:2 *2:F5:2 4:Bb3:2 4:C3:8 4:E4:8 *4:G4:2 6:A3:2 *6:A4:2 *8:Bb4:2 8:G3:4 *10:D5:2 12:Bb2:2 12:D4:8 12:G3:2 *12:G4:2 14:A3:2 *14:A4:2 14:D3:2 *14:F#4:2',
  /* 24 */ '0:Bb3:4 *0:Bb4:2 0:G3:4 *0:G4:2 *2:D5:2 4:Bb3:4 4:C3:12 *4:D4:2 4:G3:4 6:C2:2 *6:C4:10 *6:E4:2 8:A3:8 8:F2:8 *8:F4:8',
];

/**
 * 演奏順: 弱起 → 第 1〜8 小節 → (反復) 第 1〜8 小節 → 第 9〜24 小節。
 * 第 8 小節の終わりの 8 分音符 C4 が、反復でも第 9 小節へ進むときも弱起になる。
 */
export const PERFORMANCE_ORDER: readonly number[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
];
export const PICKUP_UNITS = 4;

/**
 * テンポ (4 分音符の毎分拍数を 8 分音符ごとに)。LilyPond 版に書かれたテンポ指定そのまま:
 * 基本は ♩=56、第 8 小節 (2 回とも) と第 16 小節後半の ritard.、第 22 小節のフェルマータ、
 * 第 22 小節後半からの ritardando と終わりのフェルマータ。乱数は使わない。
 */
export const BASE_BPM = 56;
export const BAR_TEMPI: Readonly<Record<number, readonly number[]>> = {
  8: [53, 50, 47, 44, 41, 38, 35, 33],
  16: [56, 56, 56, 56, 50, 45, 40, 35],
  22: [56, 56, 56, 30, 56, 55, 54, 53],
  23: [52, 51, 50, 49, 48, 47, 46, 45],
  24: [44, 43, 42, 41, 20, 19, 18, 17],
};

export const VOICE_MELODY = 0;
export const VOICE_ACCOMP = 1;

export interface SourceNote {
  /** 原譜の小節番号 (0 = 弱起) */
  bar: number;
  /** 小節内の位置 (16 分音符単位、小数可) */
  pos: number;
  /** 長さ (16 分音符単位) */
  units: number;
  midi: number;
  melody: boolean;
}

export function parseSourceBar(bar: number): SourceNote[] {
  const text = SOURCE_BARS[bar];
  if (text === undefined) throw new Error(`No bar ${bar}`);
  return text
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const melody = tok.startsWith('*');
      const [pos, name, units] = (melody ? tok.slice(1) : tok).split(':');
      const n = { bar, pos: Number(pos), units: Number(units), midi: noteNameToMidi(name), melody };
      if (!(n.pos >= 0 && n.units > 0 && n.pos < UNITS_PER_BAR)) throw new Error(`Bad token ${tok} in bar ${bar}`);
      return n;
    });
}

/**
 * 強弱 (固定値)。曲全体が p (弱く) で、旋律は伴奏より少し強く、旋律の山 (高い音) ほどわずかに強い。
 * 最後の小節は p。
 */
export function velocityOf(n: SourceNote): number {
  if (n.melody) return Math.min(0.85, 0.62 + 0.012 * Math.max(0, n.midi - 65)) * (n.bar === 24 ? 0.85 : 1);
  return n.midi < 48 ? 0.5 : 0.4;
}

export interface TraumereiScore {
  readonly timeline: Timeline;
  readonly tempo: TempoMap;
  /** 演奏順の小節 (1 始まり) の頭の時刻 */
  timeOfBar(performedBar: number, unit?: number): number;
}

export function buildTraumereiScore(): TraumereiScore {
  const totalUnits = PICKUP_UNITS + PERFORMANCE_ORDER.length * UNITS_PER_BAR;
  const bpmAt = (unit: number): number => {
    if (unit < PICKUP_UNITS) return BASE_BPM;
    const k = Math.floor((unit - PICKUP_UNITS) / UNITS_PER_BAR);
    const src = PERFORMANCE_ORDER[k];
    const within = (unit - PICKUP_UNITS) % UNITS_PER_BAR;
    return BAR_TEMPI[src]?.[Math.floor(within / 2)] ?? BASE_BPM;
  };
  const tempo = createTempoMap(totalUnits, (u) => 60 / bpmAt(u) / 4);
  const unitOf = (performedBar: number, pos: number) =>
    performedBar === 0 ? pos : PICKUP_UNITS + (performedBar - 1) * UNITS_PER_BAR + pos;
  const raw: Omit<NoteEvent, 'id'>[] = [];
  const add = (performedBar: number, src: number) => {
    for (const n of parseSourceBar(src)) {
      const u = unitOf(performedBar, n.pos);
      const start = tempo.timeAt(u);
      const end = tempo.timeAt(u + n.units);
      raw.push({
        time: start,
        midi: n.midi,
        duration: end - start,
        release: end,
        velocity: velocityOf(n),
        voice: n.melody ? VOICE_MELODY : VOICE_ACCOMP,
        bar: performedBar,
        step: n.pos,
      });
    }
  };
  add(0, 0);
  PERFORMANCE_ORDER.forEach((src, i) => add(i + 1, src));
  // 最初の発音 (弱起の C4) が時刻 0
  const t0 = 0;
  raw.sort((a, b) => a.time - b.time || a.midi - b.midi);
  const notes: NoteEvent[] = raw.map((n, id) => ({ ...n, id, time: n.time - t0, release: n.release - t0 }));
  return {
    timeline: { notes, lastNoteTime: notes[notes.length - 1].time },
    tempo,
    timeOfBar: (performedBar, unit = 0) => tempo.timeAt(unitOf(performedBar, unit)) - t0,
  };
}
