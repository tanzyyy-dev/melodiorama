import { createTempoMap, type TempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent, type Timeline } from '../../core/timeline/types';

/**
 * J. S. Bach: Das Wohltemperierte Klavier I, Praeludium 1 C-Dur, BWV 846 (1722)
 *
 * 楽譜は 1866 年刊のバッハ協会版 (Bach-Gesellschaft Ausgabe 第14巻) に基づき、
 * 開発者が音符を直接書き起こしたもの (35 小節版。シュヴェンケによる挿入小節は含まない)。
 * 外部の MIDI ファイルは使用していない。出典は docs/ASSET_LICENSES.md を参照。
 *
 * 第 1〜32 小節は、5 音の和音を
 *   n1 n2 n3 n4 n5 n3 n4 n5 | n1 n2 n3 n4 n5 n3 n4 n5
 * の音型で 16 分音符に分散させる。n1 は 2 分音符、n2 は付点 8 分 + 4 分で保持される。
 */
export const REGULAR_BARS: readonly string[] = [
  /*  1 */ 'C4 E4 G4 C5 E5',
  /*  2 */ 'C4 D4 A4 D5 F5',
  /*  3 */ 'B3 D4 G4 D5 F5',
  /*  4 */ 'C4 E4 G4 C5 E5',
  /*  5 */ 'C4 E4 A4 E5 A5',
  /*  6 */ 'C4 D4 F#4 A4 D5',
  /*  7 */ 'B3 D4 G4 D5 G5',
  /*  8 */ 'B3 C4 E4 G4 C5',
  /*  9 */ 'A3 C4 E4 G4 C5',
  /* 10 */ 'D3 A3 D4 F#4 C5',
  /* 11 */ 'G3 B3 D4 G4 B4',
  /* 12 */ 'G3 Bb3 E4 G4 C#5',
  /* 13 */ 'F3 A3 D4 A4 D5',
  /* 14 */ 'F3 Ab3 D4 F4 B4',
  /* 15 */ 'E3 G3 C4 G4 C5',
  /* 16 */ 'E3 F3 A3 C4 F4',
  /* 17 */ 'D3 F3 A3 C4 F4',
  /* 18 */ 'G2 D3 G3 B3 F4',
  /* 19 */ 'C3 E3 G3 C4 E4',
  /* 20 */ 'C3 G3 Bb3 C4 E4',
  /* 21 */ 'F2 F3 A3 C4 E4',
  /* 22 */ 'F#2 C3 A3 C4 Eb4',
  /* 23 */ 'Ab2 F3 B3 C4 D4',
  /* 24 */ 'G2 F3 G3 B3 D4',
  /* 25 */ 'G2 E3 G3 C4 E4',
  /* 26 */ 'G2 D3 G3 C4 F4',
  /* 27 */ 'G2 D3 G3 B3 F4',
  /* 28 */ 'G2 Eb3 A3 C4 F#4',
  /* 29 */ 'G2 E3 G3 C4 G4',
  /* 30 */ 'G2 D3 G3 C4 F4',
  /* 31 */ 'G2 D3 G3 B3 F4',
  /* 32 */ 'C2 C3 G3 Bb3 E4',
];

/** 第 33・34 小節: 主音保続上の上行・下行音型 (16 分音符 16 個) */
export const CADENZA_BARS: readonly string[] = [
  /* 33 */ 'C2 C3 F4 A4 C5 F5 C5 A4 C5 A4 F4 A4 F4 D4 F4 D4',
  /* 34 */ 'C2 B2 G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4',
];

/** 第 35 小節: 終止和音 (全音符) */
export const FINAL_CHORD = 'C2 C3 E4 G4 C5';

export const BAR_COUNT = REGULAR_BARS.length + CADENZA_BARS.length + 1; // 35
export const STEPS_PER_BAR = 16;

/** 声部番号。1〜5 は和音の構成音 (低い順)、6 は第 33・34 小節の旋律 */
export const VOICE_RUN = 6;

/** 1 小節の中の音型: 16 分音符位置 → 和音の何番目の音か */
const FIGURE = [0, 1, 2, 3, 4, 2, 3, 4];

/**
 * 演奏解釈: 小節ごとの強弱 (0..1)。和声の緊張に沿って設計した固定値で、
 * 乱数は使わない。属音保続 (第 24〜31 小節) に向けて高まり、終止で落ち着く。
 */
export const BAR_DYNAMICS: readonly number[] = [
  0.7, 0.72, 0.74, 0.71, // 1-4  主題の提示
  0.74, 0.78, 0.8, 0.76, // 5-8
  0.74, 0.78, 0.76, // 9-11
  0.82, 0.8, 0.78, 0.74, // 12-15 半音階的な和音
  0.7, 0.68, 0.72, 0.7, // 16-19 静かに沈む
  0.76, 0.82, 0.86, 0.9, // 20-23 減七の和音で高まる
  0.8, 0.8, 0.82, 0.86, 0.9, 0.86, 0.84, 0.82, // 24-31 属音保続
  0.88, // 32 C7
  0.84, 0.78, // 33-34
  0.8, // 35
];

/** 基本テンポ (4 分音符 / 分) */
export const BASE_BPM = 66;

function bpmAt(globalStep: number): number {
  const bar = Math.floor(globalStep / STEPS_PER_BAR) + 1;
  const s = globalStep % STEPS_PER_BAR;
  // 第 23 小節末: 減七から属音保続へ入る前にわずかに息をつく
  if (bar === 23 && s >= 12) return BASE_BPM - (s - 11) * 1.2;
  // 第 32 小節後半: カデンツァへ向けて少し広げる
  if (bar === 32 && s >= 8) return BASE_BPM - (s - 7) * 0.4;
  if (bar === 33) return 62.5 - s * 0.05;
  // 第 34 小節: 終止へのリタルダンド
  if (bar === 34) {
    const u = s / 15;
    return 61.5 - 11.5 * u * u;
  }
  return BASE_BPM;
}

const TOTAL_STEPS = (BAR_COUNT - 1) * STEPS_PER_BAR + 1;

export function createPreludeTempo(): TempoMap {
  // 最終和音のステップには次がないため、最後のステップ長は終止のテンポで代用する
  return createTempoMap(TOTAL_STEPS, (step) => 60 / bpmAt(Math.min(step, TOTAL_STEPS - 2)) / 4);
}

function dynamicAt(bar: number, step: number): number {
  const a = BAR_DYNAMICS[bar - 1];
  const b = BAR_DYNAMICS[Math.min(BAR_DYNAMICS.length - 1, bar)];
  // 小節内でなめらかに次の小節の強さへ近づける (クレッシェンド / ディミヌエンド)
  return a + (b - a) * (step / STEPS_PER_BAR) * 0.6;
}

/** 音型内の位置ごとの重み: バスを支えに、音型の頂点をわずかに歌わせる */
const FIGURE_WEIGHT = [1.0, 0.8, 0.76, 0.74, 0.84, 0.7, 0.72, 0.8];

export interface PreludeScore {
  readonly timeline: Timeline;
  readonly tempo: TempoMap;
  /** 小節 bar の 16 分音符位置 step の時刻 */
  timeOf(bar: number, step: number): number;
}

export function parseChord(s: string): number[] {
  return s.split(/\s+/).map(noteNameToMidi);
}

export function buildPreludeScore(): PreludeScore {
  const tempo = createPreludeTempo();
  const timeOf = (bar: number, step: number) => tempo.timeAt((bar - 1) * STEPS_PER_BAR + step);
  const notes: NoteEvent[] = [];
  let id = 0;
  const push = (n: Omit<NoteEvent, 'id'>) => notes.push({ ...n, id: id++ });

  REGULAR_BARS.forEach((chordStr, i) => {
    const bar = i + 1;
    const chord = parseChord(chordStr);
    // 和音は小節いっぱい響かせ、次の小節の頭でわずかに重ねて止める (レガート)
    const barEnd = timeOf(bar + 1, 0);
    for (let half = 0; half < 2; half++) {
      for (let k = 0; k < 8; k++) {
        const step = half * 8 + k;
        const idx = FIGURE[k];
        const voice = idx + 1;
        const time = timeOf(bar, step);
        const durSteps = idx === 0 ? 8 : idx === 1 ? 7 : 1;
        const duration = timeOf(bar, half * 8 + k + durSteps) - time;
        const v = dynamicAt(bar, step) * FIGURE_WEIGHT[k] * (half === 1 ? 0.95 : 1);
        push({ time, midi: chord[idx], duration, release: barEnd + 0.06, velocity: v, voice, bar, step });
      }
    }
  });

  CADENZA_BARS.forEach((lineStr, i) => {
    const bar = REGULAR_BARS.length + 1 + i;
    const line = parseChord(lineStr);
    const barEnd = timeOf(bar + 1, 0);
    // 旋律の最高音・最低音に対する相対的な高さで強弱の山を作る
    const run = line.slice(2);
    const lo = Math.min(...run);
    const hi = Math.max(...run);
    line.forEach((midi, step) => {
      const time = timeOf(bar, step);
      const dyn = dynamicAt(bar, step);
      if (step === 0) {
        push({ time, midi, duration: barEnd - time, release: barEnd + 0.06, velocity: dyn * 0.95, voice: 1, bar, step });
      } else if (step === 1) {
        push({ time, midi, duration: barEnd - time, release: barEnd + 0.06, velocity: dyn * 0.78, voice: 2, bar, step });
      } else {
        const rel = (midi - lo) / Math.max(1, hi - lo);
        const v = dyn * (0.66 + 0.16 * rel) * (step === 2 ? 1.06 : 1);
        // 旋律は経過音が濁らないよう 4 ステップ後に止める
        const release = Math.min(barEnd + 0.06, timeOf(bar, step + 4));
        push({ time, midi, duration: timeOf(bar, step + 1) - time, release, velocity: v, voice: VOICE_RUN, bar, step });
      }
    });
  });

  // 終止和音: 下から僅かにずらして柔らかく (計 50ms)。フェルマータで長く響かせる
  const finalBar = BAR_COUNT;
  const t0 = timeOf(finalBar, 0);
  const finalVel = [0.86, 0.74, 0.66, 0.64, 0.7];
  parseChord(FINAL_CHORD).forEach((midi, i) => {
    const time = t0 + i * 0.0125;
    push({ time, midi, duration: 6, release: t0 + 8.5, velocity: finalVel[i] * BAR_DYNAMICS[finalBar - 1], voice: i + 1, bar: finalBar, step: 0 });
  });

  notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
  const sorted = notes.map((n, i) => ({ ...n, id: i }));
  return {
    timeline: { notes: sorted, lastNoteTime: sorted[sorted.length - 1].time },
    tempo,
    timeOf,
  };
}
