/**
 * 残響用インパルス応答を手続き的に生成する (外部素材を使わない)。
 * 指数減衰するステレオノイズに、時間とともに下がるローパスをかけることで
 * 「高域ほど早く減衰する」自然なホールの響きを近似する。
 */
export interface ReverbOptions {
  seconds: number;
  /** 初期反射までの遅れ (秒) */
  preDelay: number;
  /** 減衰開始時のローパス周波数 (Hz) */
  brightHz: number;
  /** 末尾のローパス周波数 (Hz) */
  darkHz: number;
  seed: number;
}

export const DEFAULT_REVERB: ReverbOptions = {
  seconds: 2.8,
  preDelay: 0.018,
  brightHz: 7500,
  darkHz: 1200,
  seed: 0x5eed,
};

/** 再現可能な疑似乱数 (mulberry32) */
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

export function createReverbImpulse(
  sampleRate: number,
  options: Partial<ReverbOptions> = {},
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const o = { ...DEFAULT_REVERB, ...options };
  const length = Math.ceil(sampleRate * (o.seconds + o.preDelay));
  const pre = Math.floor(sampleRate * o.preDelay);
  const channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(length), new Float32Array(length)];
  // RT60 = seconds → 振幅は exp(-6.91 t / RT60)
  const decayK = 6.91 / o.seconds;
  for (let ch = 0; ch < 2; ch++) {
    const rand = mulberry32(o.seed + ch * 7919);
    const data = channels[ch];
    let lp = 0;
    for (let i = pre; i < length; i++) {
      const t = (i - pre) / sampleRate;
      const frac = Math.min(1, t / o.seconds);
      const cutoff = o.brightHz * Math.pow(o.darkHz / o.brightHz, frac);
      const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
      const noise = rand() * 2 - 1;
      lp += alpha * (noise - lp);
      // 立ち上がりを数ミリ秒でなめらかにして「パチッ」を防ぐ
      const fadeIn = Math.min(1, t / 0.004);
      data[i] = lp * Math.exp(-decayK * t) * fadeIn;
    }
    // 末尾 5% をフェードアウト
    const tail = Math.floor(length * 0.05);
    for (let i = 0; i < tail; i++) {
      data[length - 1 - i] *= i / tail;
    }
  }
  // 両チャンネルのエネルギーをそろえて正規化
  let energy = 0;
  for (const data of channels) for (let i = 0; i < length; i++) energy += data[i] * data[i];
  const norm = 1 / Math.sqrt(energy / 2 / (sampleRate * 0.5));
  for (const data of channels) for (let i = 0; i < length; i++) data[i] *= norm * 0.5;
  return channels;
}
