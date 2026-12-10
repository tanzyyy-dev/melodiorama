import { createTempoMap, type TempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent, type Timeline } from '../../core/timeline/types';

/**
 * Erik Satie: 1ère Gymnopédie (1888)
 *
 * 音符は Mutopia Project の LilyPond 版 (Evin Robertson 植字、底本は初版を複製した
 * Dover 版、植字者によりパブリックドメインに置かれたもの) を、開発者が 1 小節ずつ
 * テキストに書き写したもの。原曲は繰り返し記号を使わず 2 回分を書き下しているため、
 * ここでも第 1〜31 小節 + 第 1 括弧 (8 小節) + 第 1〜31 小節 + 第 2 括弧 (8 小節)
 * = 78 小節に展開する。出典は docs/ASSET_LICENSES.md を参照。
 *
 * 書式: 空白区切りのトークンを拍 (4 分音符) 単位で並べる。
 *   音名        1 拍の音          例: F#5
 *   音名:n      n 拍の音 (タイ)   例: F#4:12 (4 小節保持)
 *   A.B.C       和音              例: B3.D4.F#4:2
 *   r / r:n     休符
 *   |           小節線 (位置の検算のみ。拍の位置が 3 の倍数でなければエラー)
 */
export const BEATS_PER_BAR = 3;

const repeat = (s: string, n: number) => Array.from({ length: n }, () => s).join(' | ');

export interface SectionText {
  /** 旋律 (上声部の単音) */
  melody: string;
  /** 伴奏の和音 (中声部、終止の上声部の和音を含む) */
  chords: string;
  /** バス (下段) */
  bass: string;
  /** 下段の内声 (第 37 小節の 2・3 拍目) */
  inner: string;
}

/** 第 1〜31 小節 (2 回演奏する) */
export const SECTION_A: SectionText = {
  melody: [
    'r:3 | r:3 | r:3 | r:3',
    'r F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3 | F#4:12',
    'r F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3',
    'C#5:3 | F#5:3 | E4:9',
    'A4 B4 C5 | E5 D5 B4 | D5 C5 B4 | D5:5 D5',
    'E5 F5 G5 | A5 C5 D5 | E5 D5 B4 | D5:5 D5',
  ].join(' | '),
  chords: [
    repeat('r B3.D4.F#4:2 | r A3.C#4.F#4:2', 8),
    'r A3.C#4.F#4:2 | r B3.D4.F#4:2 | r G3.B3:2 | r B3.D4.G4:2 | r F3.A3.D4:2',
    'r A3.C4.E4:2 | r G3.B3.E4:2 | r D3.G3.B3.E4:2 | r C3.E3.A3.D4:2 | r C3.F#3.A3.D4:2',
    'r A3.C4.F4:2 | r A3.C4.E4:2 | r D3.G3.B3.E4:2 | r C3.E3.A3.D4:2 | r C3.F#3.A3.D4:2',
  ].join(' | '),
  bass: [repeat('G2:3 | D2:3', 8), 'F#2:3 | B1:3 | E2:3 | E2:3 | D2:3 | A1:3', repeat('D2:3', 9)].join(' | '),
  inner: repeat('r:3', 31),
};

/** 第 1 括弧 (第 32〜39 小節) */
export const ENDING_1: SectionText = {
  melody: 'G5:3 | F#5:3 | B4 A4 B4 | C#5 D5 E5 | C#5 D5 E5 | F#4:3 | r:3 | r:3',
  chords:
    'r B3.E4.G4:2 | r A3.C#4.F#4:2 | r B3.D4.F#4:2 | r C#4.E4.A4:2 | r A3.C#4.F#4.A4:2 | r A3.D4 B3.D4.G4 | C4.E4.A4.C5:3 | D4.F#4.A4.D5:3',
  bass: 'E2:3 | F#2:3 | B1:3 | E2:3 | E2:3 | E2:3 | A2.G3:3 | D2.A2.D3:3',
  inner: 'r:3 | r:3 | r:3 | r:3 | r:3 | r B2 E3 | r:3 | r:3',
};

/** 第 2 括弧 (曲の終わり)。ニ短調の和音で閉じる */
export const ENDING_2: SectionText = {
  melody: 'G5:3 | F5:3 | B4 C5 F5 | E5 D5 C5 | E5 D5 C5 | F4:3 | r:3 | r:3',
  chords:
    'r B3.E4.G4:2 | r A3.D4.F4.A4:2 | r A3.C4.F4:2 | r C4.E4.A4:2 | r A3.C4.F4.A4:2 | r A3.D4 B3.D4.G4 | C4.E4.A4.C5:3 | D4.F4.A4.D5:3',
  bass: 'E2:3 | E2:3 | E2:3 | E2:3 | E2:3 | E2:3 | A2.G3:3 | D2.A2.D3:3',
  inner: 'r:3 | r:3 | r:3 | r:3 | r:3 | r B2 E3 | r:3 | r:3',
};

export const SECTION_BARS = 31;
export const ENDING_BARS = 8;
/** 1 回目 (39 小節) + 2 回目 (39 小節) */
export const BAR_COUNT = 2 * (SECTION_BARS + ENDING_BARS);

/** 声部番号 */
export const VOICE_MELODY = 0;
export const VOICE_CHORD = 1;
export const VOICE_BASS = 2;

export interface ParsedEvent {
  /** 曲頭からの拍位置 */
  beat: number;
  /** 拍数 */
  beats: number;
  midis: number[];
}

/** 1 声部の文字列を拍位置つきの音符列にする */
export function parseVoice(text: string, startBeat = 0): { events: ParsedEvent[]; endBeat: number } {
  const events: ParsedEvent[] = [];
  let pos = startBeat;
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') {
      if ((pos - startBeat) % BEATS_PER_BAR !== 0) throw new Error(`Barline at beat ${pos - startBeat} in "${text.slice(0, 40)}…"`);
      continue;
    }
    const [body, len] = tok.split(':');
    const beats = len === undefined ? 1 : Number(len);
    if (!(beats > 0)) throw new Error(`Invalid length: ${tok}`);
    if (body !== 'r') events.push({ beat: pos, beats, midis: body.split('.').map(noteNameToMidi) });
    pos += beats;
  }
  return { events, endBeat: pos };
}

/**
 * 演奏解釈: 小節ごとの強弱 (原曲の小節番号 1..39 に対する倍率)。
 * 全体は pp (「遅く、痛ましく」)。楽譜のクレッシェンド・ディミヌエンドの山に沿わせた固定値で、乱数は使わない。
 */
export const BAR_DYNAMICS: readonly number[] = [
  0.86, 0.86, 0.88, 0.86, // 1-4   前奏
  0.9, 0.96, 1.0, 0.94, // 5-8   旋律の提示 (< >)
  1.0, 0.96, 0.94, 0.9, // 9-12  F#4 の保持
  0.88, 0.94, 0.98, 0.92, // 13-16
  0.94, 0.96, 0.9, 0.88, 0.86, // 17-21 ホ短調の響き
  0.92, 0.98, 1.02, 0.96, // 22-25 中間部
  0.94, 1.0, 1.04, 0.98, // 26-29
  0.92, 0.9, // 30-31
  0.98, 1.0, 0.94, 0.96, 0.96, 0.9, 0.92, 0.88, // 32-39 終わりの 8 小節
];

/** 基本テンポ (4 分音符 / 分)。Lent et douloureux */
export const BASE_BPM = 68;

/** 展開後の小節番号 (1..78) → 原曲の小節番号 (1..39) と何回目か */
export function sourceBar(bar: number): { source: number; pass: 1 | 2 } {
  const unit = SECTION_BARS + ENDING_BARS;
  return bar <= unit ? { source: bar, pass: 1 } : { source: bar - unit, pass: 2 };
}

/** 拍ごとのテンポの揺れ (1 = 基本テンポ、大きいほど遅い)。フレーズの終わりで息をつく */
function stretchAt(globalBeat: number): number {
  const bar = Math.floor(globalBeat / BEATS_PER_BAR) + 1;
  const beat = globalBeat % BEATS_PER_BAR;
  const { source, pass } = sourceBar(bar);
  if ((source === 8 || source === 16 || source === 31) && beat === 2) return 1.05;
  if (source === 21 && beat === 2) return 1.07;
  if (pass === 1) {
    if (source === 37) return 1.03;
    if (source === 38) return 1.06;
    if (source === 39) return 1.06 + 0.05 * beat;
  } else {
    // 曲の終わり: ゆっくり広げて止まる
    if (source === 36) return 1.03 + 0.02 * beat;
    if (source === 37) return 1.1 + 0.03 * beat;
    if (source === 38) return 1.2 + 0.06 * beat;
    if (source >= 39) return 1.4;
  }
  return 1;
}

const TOTAL_BEATS = BAR_COUNT * BEATS_PER_BAR;

export function createGymnopedieTempo(): TempoMap {
  return createTempoMap(TOTAL_BEATS, (beat) => (60 / BASE_BPM) * stretchAt(beat));
}

export interface GymnopedieScore {
  readonly timeline: Timeline;
  readonly tempo: TempoMap;
  /** 展開後の小節 bar (1..78) の拍 beat (0 始まり、小数可) の時刻 */
  timeOf(bar: number, beat: number): number;
}

/** 声部ごとの音量 (和音は構成音それぞれの値) */
const VOICE_LEVEL = [0.64, 0.46, 0.6];

export function buildGymnopedieScore(): GymnopedieScore {
  const tempo = createGymnopedieTempo();
  const timeOf = (bar: number, beat: number) => tempo.timeAt((bar - 1) * BEATS_PER_BAR + beat);
  const notes: Omit<NoteEvent, 'id'>[] = [];
  const lastBeat = TOTAL_BEATS - BEATS_PER_BAR;

  const sections: SectionText[] = [SECTION_A, ENDING_1, SECTION_A, ENDING_2];
  const starts = [0, 31, 39, 70].map((b) => b * BEATS_PER_BAR);
  sections.forEach((sec, si) => {
    const lines: [string, number][] = [
      [sec.melody, VOICE_MELODY],
      [sec.chords, VOICE_CHORD],
      [sec.bass, VOICE_BASS],
      [sec.inner, VOICE_BASS],
    ];
    const expectBars = si % 2 === 0 ? SECTION_BARS : ENDING_BARS;
    for (const [text, voice] of lines) {
      const { events, endBeat } = parseVoice(text, starts[si]);
      if (endBeat - starts[si] !== expectBars * BEATS_PER_BAR) throw new Error(`Section ${si} voice ${voice} has ${(endBeat - starts[si]) / 3} bars`);
      for (const ev of events) {
        const bar = Math.floor(ev.beat / BEATS_PER_BAR) + 1;
        const beatInBar = ev.beat % BEATS_PER_BAR;
        const { source } = sourceBar(bar);
        const time = tempo.timeAt(ev.beat);
        const end = tempo.timeAt(ev.beat + ev.beats);
        const isFinal = ev.beat >= lastBeat;
        // 小節内のクレッシェンド / ディミヌエンド: 次の小節の強さへなめらかに近づける
        const a = BAR_DYNAMICS[source - 1];
        const b = BAR_DYNAMICS[Math.min(BAR_DYNAMICS.length - 1, source)];
        const dyn = a + (b - a) * (beatInBar / BEATS_PER_BAR) * 0.6;
        // 第 2 括弧の最後の和音はフェルマータのように長く響かせる
        const release = isFinal ? time + 7.5 : end + (voice === VOICE_MELODY ? 0.08 : 0.12);
        // 和音は下から僅かにずらして柔らかく (最後の和音だけ少し広げる)
        const spread = ev.midis.length > 1 ? (isFinal ? 0.03 : 0.012) : 0;
        const sorted = [...ev.midis].sort((x, y) => x - y);
        sorted.forEach((midi, k) => {
          const inner = voice === VOICE_BASS && beatInBar > 0;
          const level = VOICE_LEVEL[voice] * (inner ? 0.82 : 1) * (voice === VOICE_CHORD && sorted.length > 3 ? 0.9 : 1);
          notes.push({
            time: time + k * spread,
            midi,
            duration: end - time,
            release,
            velocity: Math.min(1, level * dyn * (isFinal ? 1.05 : 1)),
            voice,
            bar,
            step: beatInBar * 4,
          });
        });
      }
    }
  });

  notes.sort((a, b) => a.time - b.time || a.voice - b.voice || a.midi - b.midi);
  const sorted: NoteEvent[] = notes.map((n, i) => ({ ...n, id: i }));
  return {
    timeline: { notes: sorted, lastNoteTime: sorted[sorted.length - 1].time },
    tempo,
    timeOf,
  };
}
