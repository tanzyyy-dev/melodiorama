import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32 } from '../../core/math';
import { midiToFrequency } from '../../core/timeline/types';
import type { Strike } from './choreography';

/**
 * 鉄球が打つ金属の音板の音色を加算合成で作る (外部サンプル不使用)。
 *
 * ・両端自由の棒の曲げ振動: 倍音は基音の 2.756 倍・5.404 倍・8.933 倍 (整数倍ではない)
 * ・旋律の真鍮の音板は高い倍音が短く鳴ってすぐ消え、基音だけが鐘のように残る
 * ・低音のブロンズのバーは長く響き、小型スピーカーでも音程が聞こえるよう 2 倍の成分をわずかに足す
 *   (裏側を削って倍音を調律した低音バーと同じ考え方)
 * ・鋼球が当たった瞬間の硬い「チッ」という接触音
 * 弱音器はない: 実物の音板と同じく、打たれたあとは自然に減衰する
 */
interface Partial {
  ratio: number;
  amp: number;
  decay: number;
}

/** 0 (低い) 〜 1 (高い) */
export function register(midi: number): number {
  return Math.min(1, Math.max(0, (midi - 43) / (83 - 43)));
}

export function barPartials(midi: number, bass: boolean): Partial[] {
  const r = register(midi);
  if (bass) {
    const tau = 2.2 - 1.0 * r;
    return [
      { ratio: 1, amp: 1, decay: tau },
      { ratio: 2, amp: 0.22, decay: tau * 0.4 },
      { ratio: 2.756, amp: 0.1, decay: 0.25 },
      { ratio: 5.404, amp: 0.035, decay: 0.06 },
    ];
  }
  const tau = 1.9 - 1.1 * r;
  return [
    { ratio: 1, amp: 1, decay: tau },
    { ratio: 1.0007, amp: 0.25, decay: tau * 0.9 },
    { ratio: 2.756, amp: 0.3, decay: 0.32 * tau },
    { ratio: 5.404, amp: 0.12, decay: 0.08 },
    { ratio: 8.933, amp: 0.05, decay: 0.03 },
  ];
}

export function barSeconds(midi: number, bass: boolean): number {
  return bass ? 7 : 5.5 - 2 * register(midi);
}

export function synthesizeBar(midi: number, bass: boolean, sampleRate: number): Float32Array<ArrayBuffer> {
  const f0 = midiToFrequency(midi);
  const length = Math.ceil(barSeconds(midi, bass) * sampleRate);
  const out = new Float32Array(length);
  const limit = sampleRate * 0.42;
  barPartials(midi, bass).forEach((p, k) => {
    const f = f0 * p.ratio;
    if (f >= limit) return;
    const w = (2 * Math.PI * f) / sampleRate;
    const c = Math.cos(w);
    const s = Math.sin(w);
    const d = Math.exp(-1 / (p.decay * sampleRate));
    let re = Math.cos(k * 1.3) * p.amp;
    let im = Math.sin(k * 1.3) * p.amp;
    const n = Math.min(length, Math.ceil(p.decay * sampleRate * 9));
    for (let i = 0; i < n; i++) {
      out[i] += im;
      const nr = (re * c - im * s) * d;
      im = (re * s + im * c) * d;
      re = nr;
    }
  });
  // 鋼球の接触音: ごく短い高域のノイズ
  const rand = mulberry32(midi * 7907 + (bass ? 1 : 0));
  const clickLen = Math.floor(sampleRate * 0.012);
  const alpha = 1 - Math.exp((-2 * Math.PI * 7000) / sampleRate);
  let lp = 0;
  let hp = 0;
  for (let i = 0; i < clickLen; i++) {
    lp += alpha * (rand() * 2 - 1 - lp);
    hp = lp - hp * 0.6;
    out[i] += hp * 0.06 * Math.exp(-i / (sampleRate * 0.0015));
  }
  const attack = Math.floor(sampleRate * 0.0015);
  for (let i = 0; i < attack; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
  const tail = Math.floor(sampleRate * 0.3);
  for (let i = 0; i < tail; i++) out[length - 1 - i] *= i / tail;
  // 最初の 0.3 秒の実効値で音量をそろえる (低音はやや大きく)
  const win = Math.min(length, Math.floor(sampleRate * 0.3));
  let sum = 0;
  for (let i = 0; i < win; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / win) || 1;
  const target = bass ? 0.15 : 0.15 * (1.05 - 0.25 * register(midi));
  const k = target / rms;
  for (let i = 0; i < length; i++) out[i] *= k;
  return out;
}

export interface SampleBank {
  sampleRate: number;
  melody: Map<number, Float32Array<ArrayBuffer>>;
  bass: Map<number, Float32Array<ArrayBuffer>>;
}

export async function renderSampleBank(strikes: readonly Strike[], sampleRate = 48000): Promise<SampleBank> {
  const melody = new Map<number, Float32Array<ArrayBuffer>>();
  const bass = new Map<number, Float32Array<ArrayBuffer>>();
  for (const s of strikes) {
    const map = s.kind === 'bass' ? bass : melody;
    if (map.has(s.midi)) continue;
    map.set(s.midi, synthesizeBar(s.midi, s.kind === 'bass', sampleRate));
    await new Promise((r) => setTimeout(r, 0));
  }
  return { sampleRate, melody, bass };
}

/** 尾を切る時刻: 曲の最後の打音から、響きが十分に減衰するまで */
export const TAIL_SECONDS = 6;

export function createCues(engine: AudioEngine, bank: SampleBank, strikes: readonly Strike[]): AudioCue[] {
  const ctx = engine.ctx;
  const toBuf = (m: Map<number, Float32Array<ArrayBuffer>>) => new Map([...m].map(([k, d]) => [k, toAudioBuffer(ctx, d, bank.sampleRate)]));
  const melody = toBuf(bank.melody);
  const bass = toBuf(bank.bass);
  const lastTime = strikes[strikes.length - 1].time;
  return strikes.map((s) => {
    const buffer = (s.kind === 'bass' ? bass : melody).get(s.midi);
    if (!buffer) throw new Error(`No sample for ${s.kind} ${s.midi}`);
    const f0 = midiToFrequency(s.midi);
    const v = s.velocity;
    return {
      time: s.time,
      play: (when: number) => {
        const voice = engine.playBuffer(buffer, when, {
          gain: (s.kind === 'bass' ? 0.9 : 0.85) * Math.pow(v, 1.4),
          pan: s.pan,
          cutoff: Math.max(1500, f0 * (3 + 10 * v * v)),
        });
        // 曲の終わりでは、最後の響きが消えたところで静かに止める
        voice.release(when + (lastTime + TAIL_SECONDS - s.time), 0.4);
      },
    };
  });
}
