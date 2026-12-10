import { createTempoMap, type TempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent, type Timeline } from '../../core/timeline/types';

/**
 * Franz Xaver Gruber: Stille Nacht (1818) — 初演時の形 (2 声とギター)
 *
 * 音符は Mutopia Project の LilyPond 版「Stille Nacht」(stille-orig、Peter Chubb 植字、
 * 底本はグルーバーの自筆譜の写真、植字者によりパブリックドメインに置かれたもの) を、
 * 開発者が 1 小節ずつ書き写したもの。今日広く歌われる形とは細部 (第 3 小節の D#、
 * 第 5・7 小節の付点のリズムなど) が異なる、作曲当時の旋律と和声である。
 *
 * 13 小節 (最後の 1 小節はギターの後奏) の有節歌曲で、原曲は 6 節。オルゴールの円盤は
 * 1 回転で 1 節を奏でるので、同じ 13 小節を 3 回 (3 節分) 演奏する。
 *
 * 書式: 16 分音符を 1 単位とし、空白区切りのトークンを並べる。6/8 拍子の 1 小節は 12 単位。
 *   音名 / 音名:n / A.B.C:n (和音) / r:n (休符) / | (小節線の検算)
 */
export const UNITS_PER_BAR = 12;
export const BARS_PER_VERSE = 13;
export const VERSES = 3;
export const BAR_COUNT = BARS_PER_VERSE * VERSES;

const D = 'D3:2 A3.D4.F#4:2 A3.D4.F#4:2';
const G = 'G2:2 G3.B3.G4:2 G3.B3.G4:2';
const A7 = 'A2 A3 C#4.E4 A3 C#4.G4 A3 A2 A3 C#4.E4 A3 C#4.G4 A3';

/** ソプラノ */
export const SOPRANO = [
  'A4:3 B4 A4:2 F#4:4 r:2',
  'A4:3 B4 A4:2 F#4:4 r:2',
  'E5:3 D#5 E5:2 C#5:4 r:2',
  'D5:3 C#5 D5:2 A4:4 r:2',
  'B4:3 C#5 B4:2 D5:3 C#5 B4:2',
  'A4:3 B4 A4:2 F#4:4 r:2',
  'B4:3 C#5 B4:2 D5:3 C#5 B4:2',
  'A4:3 B4 A4:2 F#4:4 r:2',
  'C#5:3 C#5 C#5:2 E5:2 D5:2 C#5:2',
  'D5:6 F#5:4 r:2',
  'D5:3 A4 F#4:2 A4:3 G4 E4:2',
  'D4:4 r:8',
  'r:12',
].join(' | ');

/** アルト (ソプラノの 3 度・6 度下を歌う) */
export const ALTO = [
  'F#4:3 G4 F#4:2 D4:4 r:2',
  'F#4:3 G4 F#4:2 D4:4 r:2',
  'G4:3 F#4 G4:2 E4:4 r:2',
  'F#4:3 E4 F#4:2 F#4:4 r:2',
  'G4:3 A4 G4:2 B4:3 A4 G4:2',
  'F#4:3 G4 F#4:2 D4:4 r:2',
  'G4:3 A4 G4:2 B4:3 A4 G4:2',
  'F#4:3 G4 F#4:2 D4:4 r:2',
  'E4:3 E4 E4:2 G4:2 F#4:2 E4:2',
  'F#4:6 A4:4 r:2',
  'F#4:3 F#4 D4:2 F#4:3 E4 C#4:2',
  'r:12',
  'r:12',
].join(' | ');

/** ギター (バスと和音の刻み、第 13 小節は後奏) */
export const GUITAR = [
  `${D} ${D}`,
  `${D} ${D}`,
  `${G} ${G}`,
  `${D} ${D}`,
  `${G} ${G}`,
  `${D} ${D}`,
  `${G} ${G}`,
  `${D} ${D}`,
  A7,
  'F#2.A2.D3.A3.D4.F#4:12',
  'A2.D3.A3.D4.F#4:6 A2.E3.A3.C#4.G4:6',
  A7,
  'D4.F#4 A3 G3.C#4 A3 C#4.E4 A3 A3.C#4.G4:2 D3.A3.D4.F#4:2 r:2',
].join(' | ');

export const VOICE_SOPRANO = 0;
export const VOICE_ALTO = 1;
export const VOICE_GUITAR = 2;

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
 * テンポ: 付点 4 分音符 = 50 (Largo)。オルゴールの円盤は一定の速さで回るので、
 * 演奏の途中でテンポは揺れない (リタルダンドもしない)。1 節 = 1 回転。
 */
export const DOTTED_QUARTER_BPM = 50;
export const SECONDS_PER_UNIT = 60 / DOTTED_QUARTER_BPM / 6;
export const VERSE_SECONDS = BARS_PER_VERSE * UNITS_PER_BAR * SECONDS_PER_UNIT;

export interface StilleNachtScore {
  readonly timeline: Timeline;
  readonly tempo: TempoMap;
  /** 1 節分の音符 (円盤のピンの配置。2 節目以降は同じものの繰り返し) */
  readonly verse: readonly NoteEvent[];
  timeOf(bar: number, unit: number): number;
}

/**
 * オルゴールの櫛歯は弾く強さを変えられないので、強弱は付けない (楽譜の p・mp・cresc. は
 * 再現しない)。和音は円盤上でピンを僅かにずらして置くので、下から 15ms ずつ遅れて鳴る。
 */
export const CHORD_SPREAD = 0.015;
/** 第 10 小節のアルペッジョ (分散和音の記号) */
export const ARPEGGIO_SPREAD = 0.06;

export function buildStilleNachtScore(): StilleNachtScore {
  const totalUnits = BAR_COUNT * UNITS_PER_BAR;
  const tempo = createTempoMap(totalUnits, () => SECONDS_PER_UNIT);
  const timeOf = (bar: number, unit: number) => tempo.timeAt((bar - 1) * UNITS_PER_BAR + unit);
  const verseNotes: Omit<NoteEvent, 'id'>[] = [];
  const lines: [string, number][] = [
    [SOPRANO, VOICE_SOPRANO],
    [ALTO, VOICE_ALTO],
    [GUITAR, VOICE_GUITAR],
  ];
  for (const [text, voice] of lines) {
    const { events, endUnit } = parseVoice(text);
    if (endUnit !== BARS_PER_VERSE * UNITS_PER_BAR) throw new Error(`Voice ${voice} has ${endUnit / UNITS_PER_BAR} bars`);
    for (const ev of events) {
      const bar = Math.floor(ev.unit / UNITS_PER_BAR) + 1;
      const step = ev.unit % UNITS_PER_BAR;
      const sorted = [...ev.midis].sort((a, b) => a - b);
      const spread = bar === 10 && voice === VOICE_GUITAR ? ARPEGGIO_SPREAD : CHORD_SPREAD;
      sorted.forEach((midi, k) => {
        const time = ev.unit * SECONDS_PER_UNIT + k * spread;
        const duration = ev.units * SECONDS_PER_UNIT;
        // 櫛歯は自由に鳴り続けて自然に減衰する (同じ歯を弾き直すときだけ止まる)
        verseNotes.push({ time, midi, duration, release: time + 4, velocity: 0.8, voice, bar, step });
      });
    }
  }
  const notes: Omit<NoteEvent, 'id'>[] = [];
  for (let v = 0; v < VERSES; v++) {
    for (const n of verseNotes) {
      notes.push({ ...n, time: n.time + v * VERSE_SECONDS, release: n.release + v * VERSE_SECONDS, bar: n.bar + v * BARS_PER_VERSE });
    }
  }
  const order = (a: Omit<NoteEvent, 'id'>, b: Omit<NoteEvent, 'id'>) => a.time - b.time || a.midi - b.midi || a.voice - b.voice;
  notes.sort(order);
  const all: NoteEvent[] = notes.map((n, i) => ({ ...n, id: i }));
  const verse = all.filter((n) => n.bar <= BARS_PER_VERSE);
  return { timeline: { notes: all, lastNoteTime: all[all.length - 1].time }, tempo, verse, timeOf };
}
