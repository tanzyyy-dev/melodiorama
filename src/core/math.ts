/** 作品間で共有する小さな数学関数 */

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const u = clamp((x - e0) / (e1 - e0), 0, 1);
  return u * u * (3 - 2 * u);
}

/** 再現可能な疑似乱数 (mulberry32)。同じ seed なら同じ列を返す */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 速度関数 speed(t) を積分した「累積量」を、音楽時刻の純粋な関数として返す。
 * 歯車の回転角のように「速さが変わるが、時刻から一意に決めたい」量に使う。
 */
export function createIntegralTable(from: number, to: number, speed: (t: number) => number, dt = 0.05): (t: number) => number {
  const values: number[] = [0];
  for (let t = from; t < to; t += dt) values.push(values[values.length - 1] + speed(t + dt / 2) * dt);
  return (t: number) => {
    const x = (t - from) / dt;
    if (x <= 0) return 0;
    if (x >= values.length - 1) return values[values.length - 1];
    const i = Math.floor(x);
    return values[i] + (values[i + 1] - values[i]) * (x - i);
  };
}
