import { toAudioBuffer, type AudioEngine, type Voice } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32 } from '../../core/audio/reverb';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import { barAngle, register } from './layout';

/**
 * 調律された金属バーの音色を加算合成で作る (外部サンプル不使用)。
 *
 * ・基音に、ヴィブラフォンのように 4 倍音へ調律された倍音を重ねる
 * ・打撃の瞬間だけ鳴る非整数倍音 (2.76 倍, 5.40 倍) とマレットの軽い打音
 * ・ごくわずかに離調した基音の複製で、鐘のようなゆっくりしたうなりを与える
 * ・低音は小型スピーカーでも音程が聞こえるよう 2・3 倍音を厚くする
 * ・高音ほど減衰を速く、倍音も控えめにして耳に痛くない音にする
 */
interface Partial {
  ratio: number;
  amp: number;
  decay: number;
  phase: number;
}

export function barPartials(midi: number): Partial[] {
  const reg = register(midi);
  const lerp = (a: number, b: number) => a + (b - a) * reg;
  const tau = lerp(4.6, 1.7);
  return [
    { ratio: 1, amp: 1, decay: tau, phase: 0 },
    { ratio: Math.pow(2, 1.1 / 1200), amp: 0.32, decay: tau * 0.92, phase: 1.1 },
    { ratio: 2, amp: lerp(0.5, 0.05), decay: tau * 0.5, phase: 0.4 },
    { ratio: 3, amp: lerp(0.26, 0.0), decay: tau * 0.3, phase: 2.1 },
    { ratio: 4, amp: lerp(0.16, 0.24), decay: tau * 0.24, phase: 0.9 },
    { ratio: 2.756, amp: 0.07, decay: 0.07, phase: 0.3 },
    { ratio: 5.404, amp: 0.035, decay: 0.035, phase: 1.7 },
    { ratio: 9.9, amp: lerp(0.0, 0.03), decay: 0.05, phase: 2.6 },
  ];
}

export function barSampleSeconds(midi: number): number {
  return 6.5 - 3.0 * register(midi);
}

/** 1 音分の波形 (モノラル) を生成する。結果は決定的 (同じ入力 → 同じ波形) */
export function synthesizeBar(midi: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const f0 = midiToFrequency(midi);
  const length = Math.ceil(barSampleSeconds(midi) * sampleRate);
  const out = new Float32Array(length);
  const nyquistLimit = sampleRate * 0.42;

  for (const p of barPartials(midi)) {
    const f = f0 * p.ratio;
    if (f >= nyquistLimit || p.amp <= 0) continue;
    // 複素数の回転で正弦波を作る (sin を毎サンプル計算しない)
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

  // マレットの打音: 短いノイズを柔らかく
  const rand = mulberry32(midi * 7919);
  const reg = register(midi);
  const clickLen = Math.floor(sampleRate * 0.02);
  const clickAmp = 0.05 + 0.04 * reg;
  const alpha = 1 - Math.exp((-2 * Math.PI * Math.min(9000, f0 * 6)) / sampleRate);
  let lp = 0;
  for (let i = 0; i < clickLen; i++) {
    lp += alpha * (rand() * 2 - 1 - lp);
    out[i] += lp * clickAmp * Math.exp(-i / (sampleRate * 0.004));
  }

  // 立ち上がり: マレットの接触時間 (低音ほど柔らかい)
  const attack = Math.floor(sampleRate * (0.006 - 0.003 * reg));
  for (let i = 0; i < attack; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
  // 末尾のフェード
  const tail = Math.floor(sampleRate * 0.3);
  for (let i = 0; i < tail; i++) out[length - 1 - i] *= i / tail;

  // 最初の 0.4 秒の実効値で音量をそろえる (低音はやや大きく: 等ラウドネスの補正)
  const win = Math.min(length, Math.floor(sampleRate * 0.4));
  let sum = 0;
  for (let i = 0; i < win; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / win) || 1;
  const target = 0.16 * (1.12 - 0.3 * reg);
  const k = target / rms;
  for (let i = 0; i < length; i++) out[i] *= k;
  return out;
}

/** ゼンマイを巻く音 (開始演出): 小さな爪車のクリック */
export function synthesizeClick(sampleRate: number, seed: number): Float32Array<ArrayBuffer> {
  const length = Math.floor(sampleRate * 0.06);
  const out = new Float32Array(length);
  const rand = mulberry32(seed);
  const f = 2300 + seed * 40;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const ping = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.008) * 0.25;
    const ping2 = Math.sin(2 * Math.PI * f * 1.73 * t) * Math.exp(-t / 0.005) * 0.12;
    const noise = (rand() * 2 - 1) * Math.exp(-t / 0.0025) * 0.3;
    out[i] = (ping + ping2 + noise) * 0.5;
  }
  return out;
}

/** 開始演出のクリック時刻 (音楽時刻) */
export const WINDING_CLICKS: readonly number[] = [-3.7, -3.52, -3.34, -3.16, -2.98, -2.8, -2.62, -2.44];

export interface SampleBank {
  sampleRate: number;
  bars: Map<number, Float32Array<ArrayBuffer>>;
  clicks: Float32Array<ArrayBuffer>[];
}

/** 曲で使うすべての音高の波形を生成する。UI を止めないよう 1 音ごとに処理を譲る */
export async function renderSampleBank(midis: Iterable<number>, sampleRate = 48000): Promise<SampleBank> {
  const bars = new Map<number, Float32Array<ArrayBuffer>>();
  for (const m of [...new Set(midis)].sort((a, b) => a - b)) {
    bars.set(m, synthesizeBar(m, sampleRate));
    await new Promise((r) => setTimeout(r, 0));
  }
  const clicks = [0, 1, 2].map((s) => synthesizeClick(sampleRate, s + 1));
  return { sampleRate, bars, clicks };
}

/**
 * タイムラインの音符を AudioCue に変換する。
 * ・強さはゲインと明るさ (ローパス) の両方に反映する
 * ・音は螺旋上のバーの位置に応じて左右に定位する
 * ・同じバーを打ち直したら前の響きを素早く止める (実物のバーと同じ)
 */
export function createCues(engine: AudioEngine, bank: SampleBank, notes: readonly NoteEvent[]): AudioCue[] {
  const ctx = engine.ctx;
  const buffers = new Map<number, AudioBuffer>();
  for (const [m, data] of bank.bars) buffers.set(m, toAudioBuffer(ctx, data, bank.sampleRate));
  const clickBuffers = bank.clicks.map((d) => toAudioBuffer(ctx, d, bank.sampleRate));
  const ringing = new Map<number, Voice>();

  const cues: AudioCue[] = WINDING_CLICKS.map((time, i) => ({
    time,
    play: (when: number) => {
      engine.playBuffer(clickBuffers[i % clickBuffers.length], when, { gain: 0.32 - i * 0.02, pan: -0.25 });
    },
  }));

  for (const note of notes) {
    const buffer = buffers.get(note.midi);
    if (!buffer) throw new Error(`No sample for midi ${note.midi}`);
    const f0 = midiToFrequency(note.midi);
    const v = note.velocity;
    cues.push({
      time: note.time,
      play: (when: number) => {
        const prev = ringing.get(note.midi);
        if (prev && prev.when < when) prev.release(when, 0.015);
        const voice = engine.playBuffer(buffer, when, {
          gain: 0.95 * Math.pow(v, 1.5),
          pan: Math.cos(barAngle(note.midi)) * 0.5,
          cutoff: Math.max(1400, f0 * (2.5 + 11 * v * v)),
        });
        // ダンパー: 楽譜上の和音が変わるところで響きを止める
        voice.release(when + (note.release - note.time), note.release - note.time > 5 ? 1.2 : 0.09);
        ringing.set(note.midi, voice);
      },
    });
  }
  cues.sort((a, b) => a.time - b.time);
  return cues;
}

/**
 * 映像用: バーの響きの強さ (音の包絡線と同じ考え方で計算)。
 * 発音からの経過時間と、ダンパーがかかったかどうかで決まる。
 */
export function ringLevel(note: NoteEvent, t: number): number {
  const age = t - note.time;
  if (age < 0) return 0;
  const tau = 0.55 + 1.2 * (1 - register(note.midi));
  let level = note.velocity * Math.exp(-age / tau);
  if (t > note.release) level *= Math.exp(-(t - note.release) / (note.release - note.time > 5 ? 1.2 : 0.09));
  return level;
}
