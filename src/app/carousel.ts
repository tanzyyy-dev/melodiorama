/**
 * セレクタ (円環状に並ぶカード) とランダム再生の純粋な計算。DOM に依存しないので単体テストできる。
 */

/** カード i の、現在位置 pos (小数の添字) からのずれ。円環なので [-n/2, n/2) に折り返す */
export function wrapOffset(i: number, pos: number, n: number): number {
  const d = (((i - pos) % n) + n) % n;
  return d >= n / 2 ? d - n : d;
}

/** 添字を 0..n-1 に折り返す */
export function wrapIndex(i: number, n: number): number {
  return ((Math.round(i) % n) + n) % n;
}

/**
 * 指を離したときに止まる位置。速く払ったときは、移動量が半枚に満たなくても 1 枚送る。
 * velocity は 1 秒あたりのカード枚数 (右へ払うと負)。イベントの時刻が詰まって届くと速度が
 * 過大に出るので、上限で抑え、勢いで余分に進むのは 1 枚までにする。
 */
export const MAX_FLICK_SPEED = 8;

export function snapTarget(pos: number, start: number, rawVelocity: number): number {
  const velocity = Math.max(-MAX_FLICK_SPEED, Math.min(MAX_FLICK_SPEED, rawVelocity));
  const moved = pos - start;
  if (Math.abs(velocity) > 0.9 && Math.abs(moved) < 0.5) return Math.round(start) + Math.sign(velocity);
  return Math.round(pos + velocity * 0.12);
}

export interface CardLook {
  /** カードの間隔を 1 とした横位置 */
  readonly x: number;
  readonly scale: number;
  readonly opacity: number;
  readonly z: number;
}

/** 中央のカードを正面に、左右の候補を小さく透かして並べる */
export function cardLook(offset: number): CardLook {
  const a = Math.abs(offset);
  const opacity = a <= 1 ? 1 - 0.58 * a : Math.max(0, 0.42 - 0.3 * (a - 1));
  return {
    x: offset,
    scale: 1 - 0.14 * Math.min(a, 1.5),
    opacity,
    z: Math.round(100 - a * 10),
  };
}

/**
 * ランダム再生の次の作品。まだ流していない作品から選び、全部流したら一巡したとみなす。
 * 今の作品は (他に候補があれば) 続けて選ばない。
 */
export function pickRandom(ids: readonly string[], played: ReadonlySet<string>, current: string | null,
  random: () => number = Math.random): string {
  if (ids.length === 0) throw new Error('No works registered');
  let pool = ids.filter((id) => !played.has(id) && id !== current);
  if (pool.length === 0) pool = ids.filter((id) => id !== current);
  if (pool.length === 0) pool = [...ids];
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}
