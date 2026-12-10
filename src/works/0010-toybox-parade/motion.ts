import { createIntegralTable, smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, type NoteEvent } from '../../core/timeline/types';
import { BARS, DRUM, LIFT_TRAVEL, barFor, type Bar } from './layout';
import type { Score } from './score';

export const START_TIME = -6.0;
export const TAIL = 6.6;

/** 前奏: 巻き鍵 → ふたが開く → 楽団の床が上がる → 胴が回り始める */
export const WIND = [-5.8, -4.6] as const;
export const LID_OPEN = [-4.55, -3.35] as const;
export const RISE = [-3.4, -1.45] as const;
export const DRUM_START = [-1.4, -0.65] as const;
/** 終わり: 胴が止まる → 床が下がる → ふたが閉じる (曲の終わりからの秒数) */
export const DRUM_STOP = [0.15, 0.7] as const;
export const LOWER = [1.5, 3.7] as const;
export const LID_CLOSE = [3.75, 5.0] as const;
export const LID_ANGLE = 1.92;

/**
 * 腕の運動。振り上げた腕はピンから外れると、重力と戻しばねによる一定の角加速度で落ち、
 * 打ったあとは反発係数 E で跳ね返る。上がりきる手前で止め爪にかかり、REST で静止する
 * (玉を音板の上に浮かせておくので響きを止めない)。
 */
export const ALPHA = 140;
export const E = 0.4;
export const REST = 0.06;
const LIFT_MIN = 0.07;
const LIFT_MAX = 0.32;
/** 反発で止め爪を越えるのに必要な最小の振り上げ角 */
export const MIN_TOP = REST / (E * E) * 1.08;

export const fallTime = (top: number) => Math.sqrt(2 * top / ALPHA);
export const impactSpeed = (top: number) => Math.sqrt(2 * ALPHA * top);
export function settleTime(top: number): number {
  const w = E * impactSpeed(top);
  return (w + Math.sqrt(w * w - 2 * ALPHA * REST)) / ALPHA;
}
export const desiredTop = (velocity: number) => 0.3 + 0.78 * velocity;

export interface Strike {
  readonly note: NoteEvent;
  readonly bar: Bar;
  /** 振り上げの始まり・ピンから外れる時刻・打つ時刻・止め爪に戻る時刻 */
  readonly liftStart: number;
  readonly release: number;
  readonly time: number;
  readonly settle: number;
  readonly top: number;
  /** 楽譜どおりの強さに対する、実際の打つ速さの比 */
  readonly strength: number;
}

export interface Lane {
  readonly bar: Bar;
  readonly strikes: readonly Strike[];
  readonly liftStarts: readonly number[];
}

export function planStrikes(notes: readonly NoteEvent[]): Lane[] {
  const lanes: Strike[][] = BARS.map(() => []);
  for (const note of notes) {
    const bar = barFor(note.voice, note.midi);
    const list = lanes[bar.lane];
    const previous = list.at(-1);
    const free = previous ? previous.settle : -Infinity;
    let top = desiredTop(note.velocity);
    while (top > MIN_TOP && note.time - free < fallTime(top) + LIFT_MIN) top -= 0.005;
    top = Math.max(top, MIN_TOP);
    const release = note.time - fallTime(top);
    const liftStart = release - Math.min(LIFT_MAX, release - free);
    list.push({
      note, bar, liftStart, release, time: note.time, settle: note.time + settleTime(top), top,
      strength: impactSpeed(top) / impactSpeed(desiredTop(note.velocity)),
    });
  }
  return lanes.map((strikes, lane) => ({ bar: BARS[lane], strikes, liftStarts: strikes.map((s) => s.liftStart) }));
}

/** 腕の振り上げ角 (接触位置から上向きが正) と、ピンに押された従動子の持ち上がり (0..1) */
export function armAt(lane: Lane, t: number): { phi: number; follower: number; omega: number } {
  const i = lastIndexAtOrBefore(lane.liftStarts, t);
  const s = lane.strikes[i];
  if (!s || t >= s.settle) {
    // 打ち終えた従動子は、ばねで溝の底へ戻る (外れてから 40 ms)
    return { phi: REST, follower: 0, omega: 0 };
  }
  if (t < s.release) {
    const u = (t - s.liftStart) / (s.release - s.liftStart);
    return { phi: REST + (s.top - REST) * u, follower: u * (s.top - REST) / (desiredTop(1) - REST), omega: 0 };
  }
  const drop = 1 - smoothstep(s.release, s.release + 0.04, t);
  const follower = drop * (s.top - REST) / (desiredTop(1) - REST);
  if (t < s.time) {
    const dt = t - s.release;
    return { phi: s.top - 0.5 * ALPHA * dt * dt, follower, omega: -ALPHA * dt };
  }
  const dt = t - s.time;
  const w = E * impactSpeed(s.top);
  return { phi: w * dt - 0.5 * ALPHA * dt * dt, follower, omega: w - ALPHA * dt };
}

export function buildMotion(score: Score) {
  const lanes = planStrikes(score.notes);
  const end = score.end;
  const steps = score.stepAt(end);
  // 胴の回転: 曲の位置 (8 分音符単位) の進みに比例し、始まりと終わりだけ加減速する。
  const ramp = (t: number) => smoothstep(DRUM_START[0], DRUM_START[1], t) *
    (1 - smoothstep(end + DRUM_STOP[0], end + DRUM_STOP[1], t));
  const rate = DRUM.turns * 2 * Math.PI / (steps + 6);
  const drumAngle = createIntegralTable(START_TIME, end + TAIL,
    (t) => ramp(t) * rate / score.secondsPerEighth(score.stepAt(t)), 0.005);

  const wind = (t: number) => smoothstep(WIND[0], WIND[1], t);
  const lid = (t: number) => LID_ANGLE * (smoothstep(LID_OPEN[0], LID_OPEN[1], t) -
    smoothstep(end + LID_CLOSE[0], end + LID_CLOSE[1], t));
  /** 床の高さ (上がりきって 0、しまうと -LIFT_TRAVEL) */
  const deck = (t: number) => -LIFT_TRAVEL * (1 - smoothstep(RISE[0], RISE[1], t) +
    smoothstep(end + LOWER[0], end + LOWER[1], t));
  const drumTotal = drumAngle(end + TAIL);
  /** 巻き鍵: 前奏で 2 回転巻き、胴が回るぶんだけ戻る */
  const key = (t: number) => 4 * Math.PI * wind(t) - 3.4 * Math.PI * drumAngle(t) / drumTotal -
    0.4 * Math.PI * (smoothstep(RISE[0], RISE[1], t) + smoothstep(end + LOWER[0], end + LOWER[1], t)) / 2;

  /** ピンの角度範囲 (振り上げの始まり〜外れる瞬間)。胴の回転方向に後ろから前へ並ぶ */
  const pins = lanes.flatMap((lane) => lane.strikes.map((s) => ({
    lane: lane.bar.lane, from: drumAngle(s.liftStart), to: drumAngle(s.release),
    height: DRUM.pinHeight * (s.top - REST) / (desiredTop(1) - REST),
  })));

  return { lanes, drumAngle, lid, deck, key, pins, strikes: lanes.flatMap((l) => l.strikes) };
}
export type Motion = ReturnType<typeof buildMotion>;
