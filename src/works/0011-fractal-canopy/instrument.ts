import type { AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { clamp, mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import type { Strike } from './motion';

const RATE = 32000;

/**
 * 青銅の板 (両端自由) の振動モード 1 : 2.756 : 5.404 : 8.933。中央を打つので偶数番目は節に近く弱い。
 * 響きの長さは大きい板ほど長い (幹の低音で約 2.4 秒、梢の D6 で約 0.75 秒)。
 */
const MODES = [1, 2.756, 5.404, 8.933];
const AMPS = [1, 0.06, 0.3, 0.03];

export const ringTime = (midi: number) => 2.4 * (midiToFrequency(midi) / midiToFrequency(38)) ** -0.42;

function plateTone(midi: number) {
  const f = midiToFrequency(midi);
  const tau = ringTime(midi);
  const seconds = Math.min(6, tau * 3.2 + 0.2);
  const noise = mulberry32(midi * 977 + 11);
  const out = new Float32Array(Math.ceil(seconds * RATE));
  // 高い音ほど槌の当たる音を短く・控えめに
  const knock = clamp(0.3 - (midi - 50) * 0.004, 0.12, 0.3);
  let click = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let sum = 0;
    for (let m = 0; m < MODES.length; m++) {
      const hz = f * MODES[m];
      if (hz > RATE * 0.45) continue;
      sum += AMPS[m] * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * (1 + m * m * 2.2) / tau);
    }
    // 低い板は小型スピーカーでも音程が聞こえるよう、縁の鳴りとして 2 倍音を少し足す
    if (midi < 62) sum += 0.14 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t / (0.35 * tau));
    click = click * 0.6 + (noise() * 2 - 1) * 0.4;
    sum += click * knock * Math.exp(-t / 0.005);
    out[i] = sum * smoothstep(0, 0.0015, t) * (1 - smoothstep(seconds - 0.3, seconds, t));
  }
  return out;
}

export function renderSampleBank(notes: readonly NoteEvent[]) {
  const tones = new Map<number, Float32Array<ArrayBuffer>>();
  for (const note of notes) if (!tones.has(note.midi)) tones.set(note.midi, plateTone(note.midi));
  return tones;
}

/** 声部ごとの音量 (低音の幹は 1 枚ずつが大きく、ヴァイオリンの 3 声部はそろえる) */
const GAIN = [0.1, 0.1, 0.1, 0.18];

export function createCues(
  engine: AudioEngine, bank: ReturnType<typeof renderSampleBank>, strikes: readonly Strike[],
): AudioCue[] {
  const buffers = new Map([...bank].map(([midi, samples]) => {
    const buffer = engine.ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    return [midi, buffer] as const;
  }));
  // 同じ板を打ち直す直前に前の響きを止める (槌が触れて振動が入れ替わる)
  const next = new Map<Strike, number>();
  const again = new Map<number, number>();
  for (const strike of [...strikes].sort((a, b) => b.time - a.time)) {
    next.set(strike, again.get(strike.plate.index) ?? Infinity);
    again.set(strike.plate.index, strike.time);
  }
  return [...strikes].sort((a, b) => a.time - b.time).map((strike) => ({
    time: strike.time,
    play(when) {
      const note = strike.note;
      const v = note.velocity * strike.strength ** 1.4;
      const pan = clamp(strike.plate.center.x * 0.3, -0.45, 0.45);
      const voice = engine.playBuffer(buffers.get(note.midi)!, when, {
        pan, gain: v * GAIN[strike.voice], cutoff: 3600 + 5200 * v,
      });
      const restrike = next.get(strike)!;
      if (Number.isFinite(restrike)) voice.release(when + restrike - strike.time - 0.004, 0.008);
    },
  }));
}
