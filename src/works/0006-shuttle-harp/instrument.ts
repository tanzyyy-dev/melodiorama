import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32 } from '../../core/math';
import { DAMP_TAU, type Damping } from './damper';
import { isWound, stringLength, stringX, STRING_PITCH, STRING_COUNT } from './harp';
import type { HarpNote } from './score';

/**
 * ハープの弦の音色を加算合成で作る (外部サンプル不使用)。
 *
 * ・はじかれた弦の倍音: 位置 β (弦の長さに対する割合) ではじいた三角形の初期形のフーリエ係数
 *   |sin(nπβ)| / n²。β はレールの平均の高さ (弦の下端から 0.1 m) で決める
 * ・弦の太さによるわずかな非調和性 (巻線の低音弦はやや大きい)
 * ・高い倍音ほど早く減衰し、低い弦ほど長く響く
 * ・振動面のわずかに違う 2 つの成分によるゆっくりしたうなり
 * ・革のピックが弦から外れる瞬間の、ごく小さな擦れ音
 * 響きを止めるのはダンパーの棒 (damper.ts) か、同じ弦をもう一度はじいたとき。
 */
interface Partial {
  ratio: number;
  amp: number;
  decay: number;
}

const PLUCK_HEIGHT = 0.1;

/** 基音の減衰の時定数 (秒): A1 で 7 秒、高音ほど短い */
export function fundamentalDecay(midi: number): number {
  return 7 * Math.pow(2, (-(midi - 33) / 12) * 0.6);
}

export function harpPartials(midi: number): Partial[] {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const beta = Math.min(0.4, Math.max(0.06, PLUCK_HEIGHT / stringLength(midi)));
  const b = isWound(midi) ? 1.2e-4 : 2.5e-5;
  const tau = fundamentalDecay(midi);
  const out: Partial[] = [];
  for (let n = 1; n <= 40; n++) {
    const ratio = n * Math.sqrt(1 + b * n * n);
    const f = f0 * ratio;
    if (f > 9000) break;
    const shape = Math.abs(Math.sin(n * Math.PI * beta)) / (n * n);
    const soften = 1 / Math.sqrt(1 + Math.pow(f / 2600, 4));
    const amp = (shape / Math.sin(Math.PI * beta)) * soften;
    if (amp < 1e-4) continue;
    out.push({ ratio, amp, decay: tau / (1 + 0.22 * (n - 1) + f / 1800) });
  }
  return out;
}

export function harpSeconds(midi: number): number {
  return Math.min(6, Math.max(1.4, 4 * fundamentalDecay(midi)));
}

export function synthesizeString(midi: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const length = Math.ceil(harpSeconds(midi) * sampleRate);
  const out = new Float32Array(length);
  const limit = sampleRate * 0.42;
  harpPartials(midi).forEach((p, k) => {
    for (const [detune, share, phase] of [
      [1, 0.78, k * 1.7],
      [1.00045, 0.22, k * 0.9 + 1],
    ] as const) {
      const f = f0 * p.ratio * detune;
      if (f >= limit) continue;
      const w = (2 * Math.PI * f) / sampleRate;
      const c = Math.cos(w);
      const s = Math.sin(w);
      const d = Math.exp(-1 / (p.decay * (detune === 1 ? 1 : 1.3) * sampleRate));
      let re = Math.cos(phase) * p.amp * share;
      let im = Math.sin(phase) * p.amp * share;
      const n = Math.min(length, Math.ceil(p.decay * 1.3 * sampleRate * 9));
      for (let i = 0; i < n; i++) {
        out[i] += im;
        const nr = (re * c - im * s) * d;
        im = (re * s + im * c) * d;
        re = nr;
      }
    }
  });
  // ピックが弦から外れる擦れ音
  const rand = mulberry32(midi * 4271 + 3);
  const clickLen = Math.floor(sampleRate * 0.008);
  const alpha = 1 - Math.exp((-2 * Math.PI * 4000) / sampleRate);
  let lp = 0;
  for (let i = 0; i < clickLen; i++) {
    lp += alpha * (rand() * 2 - 1 - lp);
    out[i] += lp * 0.025 * Math.exp(-i / (sampleRate * 0.0012));
  }
  const attack = Math.floor(sampleRate * 0.0012);
  for (let i = 0; i < attack; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
  const tail = Math.floor(sampleRate * 0.25);
  for (let i = 0; i < tail; i++) out[length - 1 - i] *= i / tail;
  // 最初の 0.25 秒の実効値で音量をそろえる (低音はやや控えめに)
  const win = Math.min(length, Math.floor(sampleRate * 0.25));
  let sum = 0;
  for (let i = 0; i < win; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / win) || 1;
  const u = (midi - 33) / 67;
  const target = 0.12 * (0.85 + 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.4)));
  const g = target / rms;
  for (let i = 0; i < length; i++) out[i] *= g;
  return out;
}

export interface SampleBank {
  sampleRate: number;
  strings: Map<number, Float32Array<ArrayBuffer>>;
}

export async function renderSampleBank(notes: readonly HarpNote[], sampleRate = 48000): Promise<SampleBank> {
  const strings = new Map<number, Float32Array<ArrayBuffer>>();
  for (const n of notes) {
    if (strings.has(n.midi)) continue;
    strings.set(n.midi, synthesizeString(n.midi, sampleRate));
    await new Promise((r) => setTimeout(r, 0));
  }
  return { sampleRate, strings };
}

/** 曲の最後の音から、響きが消えるまで */
export const TAIL_SECONDS = 6;

export function createCues(engine: AudioEngine, bank: SampleBank, notes: readonly HarpNote[], damping: Damping): AudioCue[] {
  const ctx = engine.ctx;
  const buffers = new Map([...bank.strings].map(([k, d]) => [k, toAudioBuffer(ctx, d, bank.sampleRate)]));
  const lastTime = notes.reduce((m, n) => Math.max(m, n.time), 0);
  const width = (STRING_COUNT - 1) * STRING_PITCH;
  return [...notes]
    .sort((a, b) => a.time - b.time)
    .map((n) => {
      const buffer = buffers.get(n.midi);
      if (!buffer) throw new Error(`No sample for ${n.midi}`);
      const f0 = 440 * Math.pow(2, (n.midi - 69) / 12);
      const v = n.velocity;
      const end = Math.min(damping.ringEnd[n.id], lastTime + TAIL_SECONDS);
      return {
        time: n.time,
        play: (when: number) => {
          const voice = engine.playBuffer(buffer, when, {
            gain: 0.9 * Math.pow(v, 1.3),
            pan: (stringX(n.midi) / width - 0.5) * 0.7,
            cutoff: Math.max(1800, f0 * (4 + 14 * v * v)),
          });
          if (Number.isFinite(end)) voice.release(when + (end - n.time), end >= lastTime + TAIL_SECONDS - 1e-6 ? 0.4 : DAMP_TAU);
        },
      };
    });
}
