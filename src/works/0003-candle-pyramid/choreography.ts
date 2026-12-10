import { smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import {
  COMB_LIFT,
  COMB_R_IN,
  COMB_R_OUT,
  STOP_ANGLE,
  tipAngle,
  tipRadius,
  toothLength,
} from './layout';
import { BARS_PER_VERSE, VERSES, VERSE_SECONDS } from './score';

/**
 * 振り付け: ろうそく → 上昇気流 → 羽根車 → 軸 → 円盤 → ピン → 櫛歯、の因果を音楽時刻 t の関数で表す。
 *
 * ・ろうそくを灯すと、熱で上昇気流が生まれ、羽根車がゆっくり回り始めて一定の速さに落ち着く
 *   (実物のクリスマスピラミッドと同じく、毎分 2 回転ほど)。
 * ・円盤の回転角 θ(t) は角速度の積分 (解析的)。演奏中は一定速なので 1 回転 = 1 節。
 * ・各音のピンは「発音時刻にその歯の先端の真下を通る」円盤上の角度に植えてある。
 *   2・3 節目は同じピンがもう一度通るだけ (単体テストで一致を確かめる)。
 * ・止め車は円盤の縁の止めピンで 1 回転に 1 歯ずつ送られ、そのカムが櫛を上げ下げする。
 *   1 節目の直前に櫛が下り (演奏開始)、3 節を弾き終えた直後に櫛が上がる (演奏終了)。
 */

/** 再生開始時の音楽時刻 */
export const START_TIME = -7.2;
/** ろうそくに火が付く時刻 (1 本ずつ) */
export const CANDLE_TIMES: readonly number[] = Array.from({ length: 8 }, (_, i) => -6.8 + i * 0.16);
/** 羽根車が回り始める時刻と、一定の速さに達する時刻 */
export const SPIN_START = -5.2;
export const SPIN_FULL = -1.4;
/** 演奏中の角速度 (1 節で 1 回転) */
export const OMEGA = (Math.PI * 2) / VERSE_SECONDS;
/** 同じ歯を弾き直せる最短の間隔 (歯の止音装置が働く時間) */
export const MIN_REPLUCK = 0.36;
/** 止め車が 1 歯送られる時刻の、節の頭からの位置 */
export const STOP_LEAD = 0.35;
/** 止め車が 1 歯分回るのにかかる時間 */
export const STOP_STEP_TIME = 0.3;

/** 角速度 ω(t)。ろうそくの熱で滑らかに立ち上がり、その後は一定 */
export function angularVelocity(t: number): number {
  return OMEGA * smoothstep(SPIN_START, SPIN_FULL, t);
}

/** 円盤 (と軸・羽根車・上の段) の回転角 θ(t) = ∫ω dt (smoothstep の解析的な積分) */
export function discAngle(t: number): number {
  const h = SPIN_FULL - SPIN_START;
  if (t <= SPIN_START) return 0;
  if (t >= SPIN_FULL) return OMEGA * (h / 2 + (t - SPIN_FULL));
  const u = (t - SPIN_START) / h;
  return OMEGA * h * (u * u * u - (u * u * u * u) / 2);
}

export interface Tooth {
  readonly index: number;
  readonly midi: number;
  /** 根元の半径 */
  readonly r: number;
  readonly length: number;
  readonly frequency: number;
  /** 先端の半径と方位 (ピンがここを通ると弾かれる) */
  readonly tipR: number;
  readonly tipAngle: number;
}

export interface Pin {
  readonly note: NoteEvent;
  readonly tooth: Tooth;
  /** 円盤に固定された角度 (θ = 0 のとき) */
  readonly angle: number;
  readonly radius: number;
}

export interface Pluck {
  readonly note: NoteEvent;
  readonly tooth: Tooth;
  /** この音を鳴らすピン (2 節目以降も 1 節目と同じピン) */
  readonly pin: Pin;
}

export interface Choreography {
  readonly teeth: readonly Tooth[];
  /** 1 節分のピン (円盤上) */
  readonly pins: readonly Pin[];
  /** 全曲の発音 (ピンが歯の先端を通る瞬間) */
  readonly plucks: readonly Pluck[];
  /** 歯ごとの発音時刻 (振動の計算用) */
  readonly plucksByTooth: readonly (readonly Pluck[])[];
  /** 止め車が送られる時刻 */
  readonly stopSteps: readonly number[];
  /** 止めピンの円盤上の角度 */
  readonly stopPinAngle: number;
  /** 止め車の回転 (歯の数、連続値) */
  stopWheel(t: number): number;
  /** 櫛の持ち上げ量 (0 = 演奏位置、COMB_LIFT = 退避) */
  combLift(t: number): number;
  /** ろうそくの炎の大きさ 0..1 */
  candleLevel(i: number, t: number): number;
}

/** 歯の割り当て: 同じ音高の音を、MIN_REPLUCK 以上間をあけて弾ける歯に順に割り当てる (節の繰り返しも考慮) */
function assignTeeth(verse: readonly NoteEvent[]): { midi: number; notes: NoteEvent[] }[] {
  const byMidi = new Map<number, NoteEvent[]>();
  for (const n of verse) {
    const list = byMidi.get(n.midi) ?? [];
    list.push(n);
    byMidi.set(n.midi, list);
  }
  const result: { midi: number; notes: NoteEvent[] }[] = [];
  for (const midi of [...byMidi.keys()].sort((a, b) => a - b)) {
    const notes = byMidi.get(midi)!.sort((a, b) => a.time - b.time);
    const teeth: NoteEvent[][] = [];
    for (const n of notes) {
      // 前の音から十分に離れ、次の節の最初の音 (1 回転後) とも離れる歯
      const ok = teeth.find((tooth) => {
        const last = tooth[tooth.length - 1];
        return n.time - last.time >= MIN_REPLUCK && tooth[0].time + VERSE_SECONDS - n.time >= MIN_REPLUCK;
      });
      if (ok) ok.push(n);
      else teeth.push([n]);
    }
    for (const t of teeth) result.push({ midi, notes: t });
  }
  return result;
}

export function buildChoreography(verse: readonly NoteEvent[], all: readonly NoteEvent[]): Choreography {
  const groups = assignTeeth(verse);
  // 低い音ほど長い歯。根元の半径は、低い音を外側に並べる
  const n = groups.length;
  const teeth: Tooth[] = groups.map((g, i) => {
    const r = COMB_R_OUT - ((COMB_R_OUT - COMB_R_IN) * i) / (n - 1);
    const length = toothLength(g.midi);
    return {
      index: i,
      midi: g.midi,
      r,
      length,
      frequency: midiToFrequency(g.midi),
      tipR: tipRadius(r, length),
      tipAngle: tipAngle(r, length),
    };
  });
  const toothOfNote = new Map<number, Tooth>();
  groups.forEach((g, i) => g.notes.forEach((note) => toothOfNote.set(note.id, teeth[i])));

  const pins: Pin[] = verse.map((note) => {
    const tooth = toothOfNote.get(note.id)!;
    return { note, tooth, angle: tooth.tipAngle - discAngle(note.time), radius: tooth.tipR };
  });

  // 全曲の発音: 2 節目以降は、1 節目の同じ位置の音と同じ歯
  const verseKey = (x: NoteEvent) => {
    const v = Math.floor((x.bar - 1) / BARS_PER_VERSE);
    return `${x.voice}:${x.midi}:${Math.round((x.time - v * VERSE_SECONDS) * 1e6)}`;
  };
  const pinByKey = new Map<string, Pin>();
  for (const p of pins) pinByKey.set(verseKey(p.note), p);
  const plucks: Pluck[] = all.map((note) => {
    const pin = pinByKey.get(verseKey(note));
    if (!pin) throw new Error(`No pin for note ${note.id}`);
    return { note, tooth: pin.tooth, pin };
  });
  const plucksByTooth: Pluck[][] = teeth.map(() => []);
  for (const p of plucks) plucksByTooth[p.tooth.index].push(p);

  // 止めピン: 各節の頭の STOP_LEAD 秒前に止め車の位置を通る
  const stopPinAngle = STOP_ANGLE - discAngle(-STOP_LEAD);
  const stopSteps = Array.from({ length: VERSES + 1 }, (_, v) => v * VERSE_SECONDS - STOP_LEAD);

  const stopWheel = (t: number): number => {
    let s = 0;
    for (const ts of stopSteps) s += smoothstep(ts - STOP_STEP_TIME / 2, ts + STOP_STEP_TIME / 2, t);
    return s;
  };
  // カムの形: 0 番の歯 (休止) と 4 番以降 (終了) で櫛を上げ、1〜3 番 (3 節の演奏中) で下ろす
  const combLift = (t: number): number => {
    const s = stopWheel(t);
    const down = smoothstep(0.2, 0.8, s) * (1 - smoothstep(VERSES + 0.2, VERSES + 0.8, s));
    return COMB_LIFT * (1 - down);
  };

  const candleLevel = (i: number, t: number): number => smoothstep(CANDLE_TIMES[i], CANDLE_TIMES[i] + 0.5, t);

  return { teeth, pins, plucks, plucksByTooth, stopSteps, stopPinAngle, stopWheel, combLift, candleLevel };
}

/** ピンの、時刻 t における世界座標の方位 */
export function pinWorldAngle(pin: Pin, t: number): number {
  return pin.angle + discAngle(t);
}
