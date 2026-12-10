import { toAudioBuffer, type AudioEngine, type Voice } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32 } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import { bassRegister, bellAngle, melodyRegister, type LanternLayout } from './layout';
import { VOICE_BASS, VOICE_CHORD, VOICE_MELODY } from './score';

/**
 * 幻想空間の 3 つの音色を加算合成で作る (外部サンプル不使用)。
 *
 *   星の鈴 (旋律)   … ガラスの鈴。澄んだ基音に僅かに離調した複製を重ねてゆっくりうならせ、
 *                      打った瞬間だけ鳴る非整数倍音で「触れた」感じを出す
 *   灯籠 (和音)     … 柔らかく立ち上がる (約 70ms) 温かい響き。偶数倍音を少し含む
 *   光の雫 (バス)   … 丸い低音の鐘。2・3 倍音を厚くして小さなスピーカーでも音程が聞こえる
 *
 * 映像の明るさ (envelope) は音と同じ時定数で計算するので、光と響きが一緒に消えていく。
 */
interface Partial {
  ratio: number;
  amp: number;
  decay: number;
  phase: number;
}

export interface Timbre {
  partials: Partial[];
  attack: number;
  seconds: number;
  /** 映像と音の主な減衰時定数 */
  tau: number;
  /** 音量をそろえるときの目標実効値 */
  target: number;
}

export function timbre(voice: number, midi: number): Timbre {
  if (voice === VOICE_MELODY) {
    const reg = melodyRegister(midi);
    const tau = 3.6 - 1.3 * reg;
    return {
      tau,
      attack: 0.012,
      seconds: 8,
      target: 0.15 * (1.05 - 0.15 * reg),
      partials: [
        { ratio: 1, amp: 1, decay: tau, phase: 0 },
        { ratio: Math.pow(2, 2.2 / 1200), amp: 0.34, decay: tau * 0.95, phase: 1.3 },
        { ratio: 2, amp: 0.2, decay: tau * 0.45, phase: 0.5 },
        { ratio: 3, amp: 0.06, decay: tau * 0.25, phase: 2.2 },
        { ratio: 4.23, amp: 0.05, decay: 0.25, phase: 0.8 },
        { ratio: 6.81, amp: 0.018, decay: 0.08, phase: 1.9 },
      ],
    };
  }
  if (voice === VOICE_CHORD) {
    const reg = Math.min(1, Math.max(0, (midi - 48) / 26));
    const tau = 2.4 - 0.6 * reg;
    return {
      tau,
      attack: 0.07,
      seconds: 5,
      target: 0.11 * (1.1 - 0.2 * reg),
      partials: [
        { ratio: 1, amp: 1, decay: tau, phase: 0 },
        { ratio: Math.pow(2, -2.8 / 1200), amp: 0.5, decay: tau, phase: 2.0 },
        { ratio: 2, amp: 0.28, decay: tau * 0.6, phase: 0.7 },
        { ratio: 3, amp: 0.1, decay: tau * 0.4, phase: 1.4 },
        { ratio: 4, amp: 0.04, decay: tau * 0.3, phase: 2.6 },
      ],
    };
  }
  const reg = bassRegister(midi);
  const tau = 3.0 - 0.8 * reg;
  return {
    tau,
    attack: 0.006,
    seconds: 5,
    target: 0.17 * (1.12 - 0.25 * reg),
    partials: [
      { ratio: 1, amp: 1, decay: tau, phase: 0 },
      { ratio: Math.pow(2, 1.4 / 1200), amp: 0.3, decay: tau * 0.9, phase: 0.9 },
      { ratio: 2, amp: 0.5, decay: tau * 0.5, phase: 0.3 },
      { ratio: 3, amp: 0.22, decay: tau * 0.3, phase: 1.7 },
      { ratio: 4, amp: 0.07, decay: 0.3, phase: 2.4 },
    ],
  };
}

/** 1 音分の波形 (モノラル)。結果は決定的 */
export function synthesize(voice: number, midi: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const tb = timbre(voice, midi);
  const f0 = midiToFrequency(midi);
  const length = Math.ceil(tb.seconds * sampleRate);
  const out = new Float32Array(length);
  const nyquistLimit = sampleRate * 0.42;

  for (const p of tb.partials) {
    const f = f0 * p.ratio;
    if (f >= nyquistLimit || p.amp <= 0) continue;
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

  if (voice === VOICE_BASS) {
    // 雫が水面に触れる小さな音: 高い音から基音の 3 倍へ下がる短いさえずり
    const len = Math.floor(sampleRate * 0.05);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const f = f0 * (8 - 5 * u);
      ph += (2 * Math.PI * f) / sampleRate;
      out[i] += Math.sin(ph) * 0.05 * Math.sin(Math.PI * u);
    }
  }
  if (voice === VOICE_MELODY) {
    // ガラスに触れたごく短い澄んだ音
    const rand = mulberry32(midi * 131);
    const len = Math.floor(sampleRate * 0.012);
    const alpha = 1 - Math.exp((-2 * Math.PI * Math.min(8000, f0 * 8)) / sampleRate);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp += alpha * (rand() * 2 - 1 - lp);
      out[i] += lp * 0.03 * Math.exp(-i / (sampleRate * 0.003));
    }
  }

  const attack = Math.max(1, Math.floor(sampleRate * tb.attack));
  for (let i = 0; i < attack; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
  const tail = Math.floor(sampleRate * 0.4);
  for (let i = 0; i < tail; i++) out[length - 1 - i] *= i / tail;

  // 最初の 0.5 秒の実効値で音量をそろえる
  const win = Math.min(length, Math.floor(sampleRate * 0.5));
  let sum = 0;
  for (let i = 0; i < win; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / win) || 1;
  const k = tb.target / rms;
  for (let i = 0; i < length; i++) out[i] *= k;
  return out;
}

/** 前奏: 月の光の柱が降りてくるときの、夜気のようなかすかな音 (ノイズを柔らかく) */
export function synthesizeAir(sampleRate: number): Float32Array<ArrayBuffer> {
  const seconds = 4.2;
  const length = Math.floor(sampleRate * seconds);
  const out = new Float32Array(length);
  const rand = mulberry32(1888);
  let a = 0;
  let b = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // 2 段のローパスで高域を落とした風の音
    const cutoff = 500 + 900 * Math.sin((Math.PI * t) / seconds);
    const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
    a += alpha * (rand() * 2 - 1 - a);
    b += alpha * (a - b);
    const env = Math.pow(Math.sin((Math.PI * t) / seconds), 2);
    out[i] = b * env * 0.22;
  }
  return out;
}

/** 前奏の音の開始時刻 */
export const AIR_TIME = -4.2;

export const SAMPLE_RATE = 32000;

export interface SampleBank {
  sampleRate: number;
  /** `${voice}:${midi}` → 波形 */
  tones: Map<string, Float32Array<ArrayBuffer>>;
  air: Float32Array<ArrayBuffer>;
}

const keyOf = (voice: number, midi: number) => `${voice}:${midi}`;

/** 曲で使うすべての (声部, 音高) の波形を生成する。UI を止めないよう 1 音ごとに処理を譲る */
export async function renderSampleBank(notes: readonly NoteEvent[], sampleRate = SAMPLE_RATE): Promise<SampleBank> {
  const tones = new Map<string, Float32Array<ArrayBuffer>>();
  for (const n of notes) {
    const key = keyOf(n.voice, n.midi);
    if (tones.has(key)) continue;
    tones.set(key, synthesize(n.voice, n.midi, sampleRate));
    await new Promise((r) => setTimeout(r, 0));
  }
  return { sampleRate, tones, air: synthesizeAir(sampleRate) };
}

/** ダンパーの時定数 (止音時刻から) */
export function releaseTimeConstant(note: NoteEvent): number {
  if (note.voice === VOICE_BASS) return 0.35;
  return note.release - note.time > 6 ? 1.2 : 0.25;
}

/**
 * 映像用: 音の包絡線と同じ考え方で計算した明るさ 0..1 (強さを含む)。
 * 立ち上がり・減衰・止音時刻からの消え方が音と一致する。
 */
export function envelope(note: NoteEvent, t: number): number {
  const age = t - note.time;
  if (age < 0) return 0;
  const tb = timbre(note.voice, note.midi);
  const rise = Math.min(1, age / Math.max(0.02, tb.attack * 1.5));
  let level = note.velocity * rise * Math.exp(-age / tb.tau);
  if (t > note.release) level *= Math.exp(-(t - note.release) / releaseTimeConstant(note));
  return level;
}

/**
 * タイムラインの音符を AudioCue に変換する。
 * ・旋律は鈴の方位、和音は灯籠の方位に応じて左右に定位する
 * ・同じ声部の同じ音高を鳴らし直したら前の響きを素早く止める
 */
export function createCues(engine: AudioEngine, bank: SampleBank, notes: readonly NoteEvent[], lanterns: LanternLayout): AudioCue[] {
  const ctx = engine.ctx;
  const buffers = new Map<string, AudioBuffer>();
  for (const [k, data] of bank.tones) buffers.set(k, toAudioBuffer(ctx, data, bank.sampleRate));
  const airBuffer = toAudioBuffer(ctx, bank.air, bank.sampleRate);
  const ringing = new Map<string, Voice>();

  const cues: AudioCue[] = [
    {
      time: AIR_TIME,
      play: (when: number) => {
        engine.playBuffer(airBuffer, when, { gain: 0.5, pan: 0 });
      },
    },
  ];

  for (const note of notes) {
    const key = keyOf(note.voice, note.midi);
    const buffer = buffers.get(key);
    if (!buffer) throw new Error(`No sample for ${key}`);
    const f0 = midiToFrequency(note.midi);
    const v = note.velocity;
    const pan =
      note.voice === VOICE_MELODY
        ? Math.cos(bellAngle(note.midi)) * 0.45
        : note.voice === VOICE_CHORD
          ? Math.cos(lanterns.angle(note.midi)) * 0.4
          : 0;
    cues.push({
      time: note.time,
      play: (when: number) => {
        const prev = ringing.get(key);
        if (prev && prev.when < when) prev.release(when, 0.04);
        const voice = engine.playBuffer(buffer, when, {
          gain: 1.1 * Math.pow(v, 1.3),
          pan,
          cutoff: Math.max(1200, f0 * (3 + 10 * v * v)),
        });
        voice.release(when + (note.release - note.time), releaseTimeConstant(note));
        ringing.set(key, voice);
      },
    });
  }
  cues.sort((a, b) => a.time - b.time);
  return cues;
}
