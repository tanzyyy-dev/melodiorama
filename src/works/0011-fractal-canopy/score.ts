import { clamp, lerp } from '../../core/math';
import { createTempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent } from '../../core/timeline/types';
import { PROGRAM } from './score-data';

/**
 * パッヘルベル《カノン》ニ長調 (3 つのヴァイオリンと通奏低音)。4/4、57 小節目の 1 拍目で終わる。
 * 位置の単位は 32 分音符 (1 小節 = 32 ステップ)。
 *
 * 第 1 ヴァイオリンの音符列 (PROGRAM) が、胴に植えたピンの並びそのもの。第 2・第 3 ヴァイオリンは
 * 同じピンを 2 小節ずつ後ろの読み取り列が読むので、楽譜上もまったく同じ音符が 2・4 小節遅れて鳴る。
 * 終わりの和音で胴が止まるので、それぞれの声部は「自分の位置で止まった音」で終わる
 * (第 1 = A4、第 2 = F#5、第 3 = D5。Mutopia 版の楽譜と同じ)。
 */
export const STEPS_PER_BAR = 32;
export const BARS = 57;
/** 第 1 ヴァイオリンの入り (第 3 小節) と、読み取り列どうしの間隔 (2 小節) */
export const ENTRY = 2 * STEPS_PER_BAR;
export const CANON_LAG = 2 * STEPS_PER_BAR;
export const VIOLINS = 3;
export const BASS = 3;
/** 最後の和音の位置 (第 57 小節の 1 拍目) */
export const FINAL = (BARS - 1) * STEPS_PER_BAR;
const TOTAL_STEPS = FINAL + 8;

/** 通奏低音の 8 音 (2 小節で一巡し、28 回くり返したあと最初の D3 で終わる) */
export const GROUND = ['D3', 'A2', 'B2', 'F#2', 'G2', 'D2', 'G2', 'A2'].map(noteNameToMidi);
export const GROUND_STEPS = 2 * STEPS_PER_BAR;
export const GROUND_CYCLES = 28;

export interface ProgramNote {
  /** 第 1 ヴァイオリンの入りからの位置 (32 分音符) */
  readonly at: number;
  readonly length: number;
  readonly midi: number;
  readonly velocity: number;
}

/**
 * 演奏解釈 (固定値): 原典に強弱記号はない。変奏の音価が細かくなるほど少し強く、
 * 32 分音符の 2 つの山 (第 17〜20・33〜36 小節) を頂点に、まばらな小節では引く。
 * 添字は第 1 ヴァイオリンの入りから数えた小節 (1 始まり)。小節の中では次の小節の値へなめらかにつなぐ。
 */
const PROGRAM_DYNAMICS = [
  0.5, 0.5, 0.52, 0.54, 0.56, 0.57, 0.58, 0.6, 0.62, 0.64, 0.66, 0.67, 0.62, 0.6, 0.6, 0.64,
  0.74, 0.78, 0.8, 0.78, 0.6, 0.58, 0.58, 0.6, 0.63, 0.65, 0.66, 0.68, 0.69, 0.7, 0.72, 0.74,
  0.78, 0.8, 0.8, 0.76, 0.64, 0.62, 0.62, 0.64, 0.66, 0.66, 0.68, 0.66, 0.62, 0.6, 0.6, 0.62,
  0.63, 0.64, 0.68, 0.7, 0.72, 0.72, 0.7,
] as const;

/** 拍の中の位置による重み (1 拍目 > 3 拍目 > 他の拍 > 8 分の裏 > 16・32 分の裏) */
function metric(at: number): number {
  const s = at % STEPS_PER_BAR;
  if (s === 0) return 1;
  if (s === 16) return 0.96;
  if (s % 8 === 0) return 0.93;
  if (s % 4 === 0) return 0.88;
  return 0.84;
}

export function programDynamic(at: number): number {
  const i = clamp(Math.floor(at / STEPS_PER_BAR), 0, PROGRAM_DYNAMICS.length - 1);
  const next = PROGRAM_DYNAMICS[Math.min(i + 1, PROGRAM_DYNAMICS.length - 1)];
  return lerp(PROGRAM_DYNAMICS[i], next, (at % STEPS_PER_BAR) / STEPS_PER_BAR);
}

export const PROGRAM_NOTES: readonly ProgramNote[] = PROGRAM.flatMap((line) => line.split(' ')).map((token) => {
  const [at, length, midi] = token.split(':').map(Number);
  return { at, length, midi, velocity: Math.min(1, programDynamic(at) * metric(at)) };
});

const BPM = 60;
/**
 * テンポは一定 (♩=60)。錘で回り調速機で速さを保つ胴は、途中で速さを変えられない。
 * 1 本のピンを 3 列が別の時刻に読むので、速さが変わると後の 2 声部だけがずれてしまう。
 * 終わりは最後の和音を響かせたまま胴が止まる。
 */
export function secondsPerStep(): number {
  return 60 / BPM / 8;
}

/** 声部の位置 (32 分音符): 第 1 ヴァイオリンは入り + at、第 k ヴァイオリンはさらに 2k 小節後 */
export const voiceStep = (voice: number, at: number) => ENTRY + voice * CANON_LAG + at;

export function buildScore() {
  const tempo = createTempoMap(TOTAL_STEPS, secondsPerStep);
  const event = (step: number, length: number, midi: number, voice: number, velocity: number) => {
    const time = tempo.timeAt(step);
    const duration = tempo.timeAt(step + length) - time;
    return {
      id: 0, time, duration, release: time + duration, midi, voice, velocity,
      bar: Math.floor(step / STEPS_PER_BAR) + 1, step: Math.floor((step % STEPS_PER_BAR) / 2),
    };
  };
  const violins = [0, 1, 2].flatMap((voice) => PROGRAM_NOTES
    .filter((note) => voiceStep(voice, note.at) <= FINAL)
    .map((note) => {
      const step = voiceStep(voice, note.at);
      // 最後の和音は、どの声部も 4 分音符で置く (楽譜どおり)
      const length = step === FINAL ? 8 : note.length;
      return event(step, length, note.midi, voice, note.velocity);
    }));
  const bass = [...Array(GROUND_CYCLES * GROUND.length + 1).keys()].map((i) =>
    event(i * 8, 8, GROUND[i % GROUND.length], BASS, i % GROUND.length === 0 ? 0.66 : 0.6));
  const notes: NoteEvent[] = [...violins, ...bass]
    .sort((a, b) => a.time - b.time || a.voice - b.voice || a.midi - b.midi)
    .map((note, id) => ({ ...note, id }));
  return {
    notes,
    tempo,
    timeAtStep: (step: number) => tempo.timeAt(step),
    timeAtBar: (n: number) => tempo.timeAt((n - 1) * STEPS_PER_BAR),
    stepAt: (t: number) => tempo.stepAt(t),
    /** 最後の和音の時刻 */
    final: tempo.timeAt(FINAL),
    end: tempo.timeAt(TOTAL_STEPS),
  };
}
export type Score = ReturnType<typeof buildScore>;
