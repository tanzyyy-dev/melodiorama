import { toAudioBuffer, type AudioEngine, type Voice } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32 } from '../../core/math';
import type { Choreography, Pluck, Tooth } from './choreography';
import { CANDLE_TIMES } from './choreography';
import { COMB_ANGLE } from './layout';

/**
 * 櫛歯 (片持ち梁) の音色を加算合成で作る (外部サンプル不使用)。
 *
 * ・片持ち梁の振動モードは基音の 6.27 倍・17.55 倍 (非整数倍)。弾いた直後だけ鳴る金属的な輝き
 * ・調律された歯の基音と、共鳴箱で強まる 2 倍音
 * ・ピンが歯の先端を離れる瞬間の小さな打音
 * ・低い歯ほど長く響き、高い歯ほど短い
 */
interface Partial {
  ratio: number;
  amp: number;
  decay: number;
  phase: number;
}

/** 0 (最低音 F#2) .. 1 (最高音 F#5) */
export function register(midi: number): number {
  return Math.min(1, Math.max(0, (midi - 42) / 36));
}

export function toothTau(midi: number): number {
  return 3.4 - 2.4 * register(midi);
}

export function toothPartials(midi: number): Partial[] {
  const reg = register(midi);
  const tau = toothTau(midi);
  return [
    { ratio: 1, amp: 1, decay: tau, phase: 0 },
    { ratio: Math.pow(2, 1.6 / 1200), amp: 0.22, decay: tau * 0.9, phase: 1.2 },
    { ratio: 2, amp: 0.3 - 0.18 * reg, decay: tau * 0.4, phase: 0.6 },
    { ratio: 3, amp: 0.1 * (1 - reg), decay: tau * 0.25, phase: 2.0 },
    { ratio: 6.267, amp: 0.14, decay: 0.12, phase: 0.4 },
    { ratio: 17.55, amp: 0.035, decay: 0.025, phase: 1.5 },
  ];
}

export const TOOTH_SECONDS = 4.5;

export function synthesizeTooth(midi: number, frequency: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const length = Math.ceil(TOOTH_SECONDS * sampleRate);
  const out = new Float32Array(length);
  const limit = sampleRate * 0.42;
  for (const p of toothPartials(midi)) {
    const f = frequency * p.ratio;
    if (f >= limit || p.amp <= 0) continue;
    const w = (2 * Math.PI * f) / sampleRate;
    const c = Math.cos(w);
    const s = Math.sin(w);
    const d = Math.exp(-1 / (p.decay * sampleRate));
    let re = Math.cos(p.phase) * p.amp;
    let im = Math.sin(p.phase) * p.amp;
    const n = Math.min(length, Math.ceil(p.decay * sampleRate * 9));
    for (let i = 0; i < n; i++) {
      out[i] += im;
      const nr = (re * c - im * s) * d;
      im = (re * s + im * c) * d;
      re = nr;
    }
  }
  // ピンが離れる瞬間の打音
  const rand = mulberry32(midi * 977);
  const clickLen = Math.floor(sampleRate * 0.008);
  const alpha = 1 - Math.exp((-2 * Math.PI * 7000) / sampleRate);
  let lp = 0;
  for (let i = 0; i < clickLen; i++) {
    lp += alpha * (rand() * 2 - 1 - lp);
    out[i] += lp * 0.06 * Math.exp(-i / (sampleRate * 0.0015));
  }
  const attack = Math.floor(sampleRate * 0.002);
  for (let i = 0; i < attack; i++) out[i] *= i / attack;
  const tail = Math.floor(sampleRate * 0.3);
  for (let i = 0; i < tail; i++) out[length - 1 - i] *= i / tail;
  // 実効値で音量をそろえる (低い歯はやや大きく: 小さなスピーカーと等ラウドネスの補正)
  const win = Math.min(length, Math.floor(sampleRate * 0.3));
  let sum = 0;
  for (let i = 0; i < win; i++) sum += out[i] * out[i];
  const k = (0.13 * (1.15 - 0.35 * register(midi))) / (Math.sqrt(sum / win) || 1);
  for (let i = 0; i < length; i++) out[i] *= k;
  return out;
}

/** ろうそくの芯に火が移る音 (ごく小さな、柔らかいノイズ) */
export function synthesizeFlame(sampleRate: number, seed: number): Float32Array<ArrayBuffer> {
  const length = Math.floor(sampleRate * 0.35);
  const out = new Float32Array(length);
  const rand = mulberry32(seed * 31 + 7);
  let a = 0;
  let b = 0;
  const alpha = 1 - Math.exp((-2 * Math.PI * 900) / sampleRate);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    a += alpha * (rand() * 2 - 1 - a);
    b += alpha * (a - b);
    const env = (1 - Math.exp(-t / 0.01)) * Math.exp(-t / 0.08);
    out[i] = b * env * 0.9;
  }
  return out;
}

export const SAMPLE_RATE = 44100;

export interface SampleBank {
  sampleRate: number;
  /** 歯の番号 → 波形 */
  teeth: Float32Array<ArrayBuffer>[];
  flames: Float32Array<ArrayBuffer>[];
}

export async function renderSampleBank(teeth: readonly Tooth[], sampleRate = SAMPLE_RATE): Promise<SampleBank> {
  const out: Float32Array<ArrayBuffer>[] = [];
  const cache = new Map<number, Float32Array<ArrayBuffer>>();
  for (const t of teeth) {
    // 同じ音高の歯は同じ調律なので波形を共有する
    let data = cache.get(t.midi);
    if (!data) {
      data = synthesizeTooth(t.midi, t.frequency, sampleRate);
      cache.set(t.midi, data);
      await new Promise((r) => setTimeout(r, 0));
    }
    out.push(data);
  }
  const flames = [1, 2, 3].map((s) => synthesizeFlame(sampleRate, s));
  return { sampleRate, teeth: out, flames };
}

/** 止音装置: 同じ歯を弾き直す DAMPER_LEAD 秒前から、時定数 DAMPER_TC で振動を止める */
export const DAMPER_LEAD = 0.05;
export const DAMPER_TC = 0.012;

/**
 * 映像用: 歯の振動の大きさ (音の包絡線と同じ時定数)。
 * 弾き直されると (止音装置で) 前の振動は止まる。
 */
export function toothLevel(pluck: Pluck, next: Pluck | undefined, t: number): number {
  const age = t - pluck.note.time;
  if (age < 0) return 0;
  let level = pluck.note.velocity * Math.exp(-age / toothTau(pluck.tooth.midi));
  if (next && t > next.note.time - DAMPER_LEAD) level *= Math.exp(-(t - (next.note.time - DAMPER_LEAD)) / DAMPER_TC);
  return level;
}

export function createCues(engine: AudioEngine, bank: SampleBank, choreo: Choreography): AudioCue[] {
  const ctx = engine.ctx;
  const buffers = bank.teeth.map((d) => toAudioBuffer(ctx, d, bank.sampleRate));
  const flameBuffers = bank.flames.map((d) => toAudioBuffer(ctx, d, bank.sampleRate));
  const ringing = new Map<number, Voice>();
  const cues: AudioCue[] = CANDLE_TIMES.map((time, i) => ({
    time,
    play: (when: number) => {
      engine.playBuffer(flameBuffers[i % flameBuffers.length], when, { gain: 0.22, pan: Math.cos((i * Math.PI) / 4) * 0.5 });
    },
  }));
  // 櫛は円盤の正面やや右にあるので、低い歯 (外側) ほど少し右に定位する
  const panOf = (tooth: Tooth) => Math.cos(COMB_ANGLE) * 0.3 + (tooth.r - 1.1) * 0.25;
  for (const p of choreo.plucks) {
    const buffer = buffers[p.tooth.index];
    const v = p.note.velocity;
    cues.push({
      time: p.note.time,
      play: (when: number) => {
        const prev = ringing.get(p.tooth.index);
        // 同じ歯を弾き直すときは、止音装置が直前に振動を止める
        if (prev && prev.when < when) prev.release(Math.max(prev.when, when - DAMPER_LEAD), DAMPER_TC);
        const voice = engine.playBuffer(buffer, when, { gain: 0.56 * v, pan: panOf(p.tooth), cutoff: 9000 });
        ringing.set(p.tooth.index, voice);
      },
    });
  }
  cues.sort((a, b) => a.time - b.time);
  return cues;
}
