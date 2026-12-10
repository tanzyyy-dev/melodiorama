import { LEFT_HAND, PEDAL, RIGHT_HAND, TICKS_PER_QUARTER, WRITTEN_END } from './score-data';

/**
 * 《エリーゼのために》(ベートーヴェン, WoO 59, 1810) を演奏順の音符列にする。
 *
 * ・反復記号 (2 か所、どちらも 1 番括弧・2 番括弧つき) を楽譜どおりに展開する
 * ・テンポは 4 分音符 = 69 で一定。ゼンマイと調速機で動く機械なので、リタルダンドはしない
 * ・強弱は楽譜の区分ごとに決めた固定値 (乱数は使わない)
 */
export const QUARTER_BPM = 69;
export const SECONDS_PER_TICK = 60 / QUARTER_BPM / TICKS_PER_QUARTER;

/**
 * 演奏順: 楽譜の tick 区間 [from, to) を順に並べる。
 * 冒頭 8 小節 (1 番括弧) → 冒頭 7 小節 + 2 番括弧 → 中間部 + 1 番括弧 → 中間部 + 2 番括弧から終わりまで
 */
export const PLAY_ORDER: readonly (readonly [number, number])[] = [
  [0, 4608],
  [0, 4224],
  [4608, 5184],
  [5184, 13248],
  [5184, 12672],
  [13248, WRITTEN_END],
];

export const HAND_RIGHT = 0;
export const HAND_LEFT = 1;

export interface WrittenNote {
  readonly tick: number;
  readonly ticks: number;
  readonly midi: number;
  readonly hand: number;
}

export interface HarpNote {
  /** 演奏順の連番 */
  readonly id: number;
  /** 発音時刻 (秒、最初の音が 0) */
  readonly time: number;
  readonly midi: number;
  /** 楽譜上の音価 (秒) */
  readonly duration: number;
  /** 強さ 0..1 */
  readonly velocity: number;
  readonly hand: number;
  /** 楽譜上の位置 (tick) */
  readonly writtenTick: number;
}

export interface HarpScore {
  readonly notes: readonly HarpNote[];
  /** ペダル (響きを残す区間) [開始秒, 終了秒] */
  readonly pedal: readonly (readonly [number, number])[];
  /** 演奏の終わり (最後の小節の休符の終わり) */
  readonly endTime: number;
}

export function parseHand(text: string, hand: number): WrittenNote[] {
  return text
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const [tick, ticks, midi] = tok.split(':').map(Number);
      if (![tick, ticks, midi].every(Number.isFinite) || ticks <= 0) throw new Error(`Bad note: ${tok}`);
      return { tick, ticks, midi, hand };
    });
}

export function writtenNotes(): WrittenNote[] {
  return [...parseHand(RIGHT_HAND, HAND_RIGHT), ...parseHand(LEFT_HAND, HAND_LEFT)].sort(
    (a, b) => a.tick - b.tick || a.hand - b.hand || a.midi - b.midi,
  );
}

/**
 * 強弱 (楽譜の区分ごとの固定値)。楽譜の位置 tick で決まる。
 *   主題 (pp, Poco moto) 0.52 / 第 2 主題・ヘ長調の部分 0.6 / 低音の連打の部分 0.5 → 0.84 のクレッシェンド
 *   アルペッジョの下行 0.7 → 0.45 / 最後の主題 0.5
 */
export function sectionLevel(tick: number): number {
  if (tick < 5184) return 0.52;
  if (tick < 8448) return 0.6;
  if (tick < 13824) return 0.52;
  if (tick < 22272) return 0.62;
  if (tick < 24576) return 0.52;
  if (tick < 30336) return 0.6;
  if (tick < 34560) return 0.52;
  if (tick < 44928) return 0.5 + 0.34 * ((tick - 34560) / (44928 - 34560));
  if (tick < 47808) return 0.7 - 0.25 * ((tick - 44928) / (47808 - 44928));
  return 0.5;
}

export function buildScore(): HarpScore {
  const written = writtenNotes();
  const raw: Omit<HarpNote, 'id' | 'velocity'>[] = [];
  const pedal: [number, number][] = [];
  let offset = 0;
  for (const [from, to] of PLAY_ORDER) {
    for (const n of written) {
      if (n.tick < from || n.tick >= to) continue;
      if (n.tick + n.ticks > to) throw new Error(`Note crosses a repeat boundary at ${n.tick}`);
      raw.push({
        time: (offset + n.tick - from) * SECONDS_PER_TICK,
        midi: n.midi,
        duration: n.ticks * SECONDS_PER_TICK,
        hand: n.hand,
        writtenTick: n.tick,
      });
    }
    for (const [on, off] of PEDAL) {
      const a = Math.max(on, from);
      const b = Math.min(off, to);
      if (b > a) pedal.push([(offset + a - from) * SECONDS_PER_TICK, (offset + b - from) * SECONDS_PER_TICK]);
    }
    offset += to - from;
  }
  raw.sort((a, b) => a.time - b.time || b.midi - a.midi);
  // 和音の中の位置で少し差をつける: 右手の最高音 (旋律) をわずかに強く、左手はやや控えめに
  const notes: HarpNote[] = raw.map((n, id) => {
    let v = sectionLevel(n.writtenTick);
    if (n.hand === HAND_LEFT) v *= 0.86;
    else {
      const top = raw.every((o) => o === n || Math.abs(o.time - n.time) > 1e-6 || o.hand !== HAND_RIGHT || o.midi <= n.midi);
      if (top) v *= 1.06;
      else v *= 0.9;
    }
    return { ...n, id, velocity: Math.min(1, v) };
  });
  return { notes, pedal, endTime: offset * SECONDS_PER_TICK };
}

/** 楽譜の位置 tick が演奏される時刻 (反復で 2 回演奏される位置は 2 つ) */
export function performanceTimes(tick: number): number[] {
  const out: number[] = [];
  let offset = 0;
  for (const [from, to] of PLAY_ORDER) {
    if (tick >= from && tick < to) out.push((offset + tick - from) * SECONDS_PER_TICK);
    offset += to - from;
  }
  return out;
}
