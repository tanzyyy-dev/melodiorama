import { createTempoMap, type TempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent, type Timeline } from '../../core/timeline/types';

/**
 * メヌエット ト長調 BWV Anh. 114 (クリスティアン・ペツォルト作とされる。
 * 《アンナ・マグダレーナ・バッハのための音楽帳》1725 年)
 *
 * 音符は Mutopia Project の LilyPond 版 (Allen Garvin 植字、底本はバッハ協会版、
 * 植字者によりパブリックドメインに置かれたもの) を 1 小節ずつ書き写したもの。
 * 同じ版の MIDI と音高・拍位置を照合した (相違は装飾音だけ。DESIGN.md「選曲」を参照)。
 * 装飾音 (モルデント・プラルトリラー・第 8 小節の前打音) は演奏しない: 鉄球が 1 回当たると
 * 1 音が鳴る装置なので、装飾の細かい音を鳴らせない。
 *
 * 書式: 8 分音符を 1 単位とし、3/4 拍子の 1 小節は 6 単位。
 *   音名:長さ / A.B (和音) / r:長さ (休符) / | (小節線の検算)
 */
export const UNITS_PER_BAR = 6;

/** 右手 (旋律)。前半 16 小節 */
export const MELODY_A = [
  'D5:2 G4 A4 B4 C5',
  'D5:2 G4:2 G4:2',
  'E5:2 C5 D5 E5 F#5',
  'G5:2 G4:2 G4:2',
  'C5:2 D5 C5 B4 A4',
  'B4:2 C5 B4 A4 G4',
  'F#4:2 G4 A4 B4 G4',
  'A4:6',
  'D5:2 G4 A4 B4 C5',
  'D5:2 G4:2 G4:2',
  'E5:2 C5 D5 E5 F#5',
  'G5:2 G4:2 G4:2',
  'C5:2 D5 C5 B4 A4',
  'B4:2 C5 B4 A4 G4',
  'A4:2 B4 A4 G4 F#4',
  'G4:6',
].join(' | ');

/** 右手 (旋律)。後半 16 小節 */
export const MELODY_B = [
  'B5:2 G5 A5 B5 G5',
  'A5:2 D5 E5 F#5 D5',
  'G5:2 E5 F#5 G5 D5',
  'C#5:2 B4 C#5 A4:2',
  'A4 B4 C#5 D5 E5 F#5',
  'G5:2 F#5:2 E5:2',
  'F#5:2 A4:2 C#5:2',
  'D5:6',
  'D5:2 G4 F#4 G4:2',
  'E5:2 G4 F#4 G4:2',
  'D5:2 C5:2 B4:2',
  'A4 G4 F#4 G4 A4:2',
  'D4 E4 F#4 G4 A4 B4',
  'C5:2 B4:2 A4:2',
  'B4 D5 G4:2 F#4:2',
  'G4:6',
].join(' | ');

/** 左手。前半 16 小節 (第 1 小節は G3・B3・D4 の和音) */
export const BASS_A = [
  'G3.B3.D4:4 A3:2',
  'B3:6',
  'C4:6',
  'B3:6',
  'A3:6',
  'G3:6',
  'D4:2 B3:2 G3:2',
  'D4:2 D3 C4 B3 A3',
  'B3:4 A3:2',
  'G3:2 B3:2 G3:2',
  'C4:6',
  'B3:2 C4 B3 A3 G3',
  'A3:4 F#3:2',
  'G3:4 B3:2',
  'C4:2 D4:2 D3:2',
  'G3:4 G2:2',
].join(' | ');

/**
 * 左手。後半 16 小節。第 25・26・29 小節は 2 声 (下声の上に、2 拍目から上声が重なる) なので、
 * 上声を BASS_B_UPPER に分けて書く。第 32 小節の B3・D4 は楽譜では右手の譜表にある和音の下 2 音
 */
export const BASS_B = [
  'G3:6',
  'F#3:6',
  'E3:2 G3:2 E3:2',
  'A3:4 A2:2',
  'A3:6',
  'B3:2 D4:2 C#4:2',
  'D4:2 F#3:2 A3:2',
  'D4:2 D3:2 C4:2',
  'B3:4 B3:2',
  'C4:4 C4:2',
  'B3:2 A3:2 G3:2',
  'D4:4 r:2',
  'D3:6',
  'E3:2 G3:2 F#3:2',
  'G3:2 B2:2 D3:2',
  'G3.B3.D4:2 D3:2 G2:2',
].join(' | ');

export const BASS_B_UPPER = [
  'r:6', 'r:6', 'r:6', 'r:6', 'r:6', 'r:6', 'r:6', 'r:6',
  'r:2 D4:4',
  'r:2 E4:4',
  'r:6',
  'r:6',
  'r:4 F#3:2',
  'r:6', 'r:6', 'r:6',
].join(' | ');

export const VOICE_MELODY = 0;
export const VOICE_BASS = 1;

export interface ParsedEvent {
  unit: number;
  units: number;
  midis: number[];
}

export function parseVoice(text: string): { events: ParsedEvent[]; endUnit: number } {
  const events: ParsedEvent[] = [];
  let pos = 0;
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') {
      if (pos % UNITS_PER_BAR !== 0) throw new Error(`Barline at unit ${pos}`);
      continue;
    }
    const [body, len] = tok.split(':');
    const units = len === undefined ? 1 : Number(len);
    if (!(units > 0)) throw new Error(`Invalid length: ${tok}`);
    if (body !== 'r') events.push({ unit: pos, units, midis: body.split('.').map(noteNameToMidi) });
    pos += units;
  }
  return { events, endUnit: pos };
}

/**
 * テンポ: 4 分音符 = 100 (8 分音符 0.3 秒)。ゼンマイと調速機で動く機械なので、最初から最後まで
 * 同じ速さで進む (リタルダンドもしない)。前半・後半はそれぞれ同じコースを 2 個の鉄球が走るので、
 * 1 回目と 2 回目の時間の流れが同じである必要もある。
 */
export const QUARTER_BPM = 100;
export const SECONDS_PER_UNIT = 60 / QUARTER_BPM / 2;
/** 演奏順: 前半 2 回、後半 2 回 (反復記号どおり) */
export const SECTIONS = ['A', 'A', 'B', 'B'] as const;
export const BARS_PER_SECTION = 16;
export const BAR_COUNT = BARS_PER_SECTION * SECTIONS.length;
export const SECTION_SECONDS = BARS_PER_SECTION * 6 * SECONDS_PER_UNIT;

export interface MinuetScore {
  readonly timeline: Timeline;
  readonly tempo: TempoMap;
  /** 演奏順の小節 (1 始まり) と単位位置 → 時刻 */
  timeOf(bar: number, unit?: number): number;
}

export function buildMinuetScore(): MinuetScore {
  const totalUnits = BAR_COUNT * UNITS_PER_BAR;
  const tempo = createTempoMap(totalUnits, () => SECONDS_PER_UNIT);
  const timeOf = (bar: number, unit = 0) => tempo.timeAt((bar - 1) * UNITS_PER_BAR + unit);
  const lines: [string, string, number][] = [
    [MELODY_A, MELODY_B, VOICE_MELODY],
    [BASS_A, BASS_B, VOICE_BASS],
    ['r:6 | '.repeat(15) + 'r:6', BASS_B_UPPER, VOICE_BASS],
  ];
  const raw: Omit<NoteEvent, 'id'>[] = [];
  for (const [a, b, voice] of lines) {
    const pa = parseVoice(a);
    const pb = parseVoice(b);
    for (const p of [pa, pb]) if (p.endUnit !== BARS_PER_SECTION * UNITS_PER_BAR) throw new Error(`Section has ${p.endUnit} units`);
    SECTIONS.forEach((sec, k) => {
      const offset = k * BARS_PER_SECTION * UNITS_PER_BAR;
      for (const ev of (sec === 'A' ? pa : pb).events) {
        const u = offset + ev.unit;
        const time = tempo.timeAt(u);
        const end = tempo.timeAt(u + ev.units);
        for (const midi of ev.midis) {
          raw.push({
            time,
            midi,
            duration: end - time,
            release: end,
            velocity: voice === VOICE_MELODY ? 0.8 : 0.62,
            voice,
            bar: Math.floor(u / UNITS_PER_BAR) + 1,
            step: (u % UNITS_PER_BAR) * 2,
          });
        }
      }
    });
  }
  raw.sort((x, y) => x.time - y.time || x.voice - y.voice || x.midi - y.midi);
  const notes: NoteEvent[] = raw.map((n, id) => ({ ...n, id }));
  return { timeline: { notes, lastNoteTime: notes[notes.length - 1].time }, tempo, timeOf };
}
