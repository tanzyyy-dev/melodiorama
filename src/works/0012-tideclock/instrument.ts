import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import { mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import { exchange } from './motion';

const RATE = 32000;
const key = (n: NoteEvent) => n.midi + 128 * n.voice;

// 上声は複弦の銀線、低声は太い絹弦。撥く位置で倍音の節が変わる。
function pluck({ midi, voice }: NoteEvent) {
  const f = midiToFrequency(midi);
  const tau = 1.25 * (220 / f) ** 0.36;
  const out = new Float32Array(RATE * 5);
  const noise = mulberry32(midi);
  for (let h = 1; h <= 15; h++) {
    const hz = h * f * Math.sqrt(1 + 0.000038 * (h * h - 1));
    if (hz > 13000) break;
    const amplitude = Math.sin(h * (voice ? 0.72 : 0.51)) / h ** 1.53;
    const decay = Math.exp(-(1 + 0.24 * (h - 1) ** 1.55) / (tau * RATE));
    const phase = (hz * 2 * Math.PI) / RATE;
    let level = amplitude;
    for (let i = 0; i < out.length && Math.abs(level) > 0.00001; i++) {
      const p = i * phase;
      out[i] += level * (voice ? Math.sin(p) : 0.63 * Math.sin(p) + 0.37 * Math.sin(p * 1.00165));
      level *= decay;
    }
  }
  let rms = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] += (noise() - 0.5) * 0.13 * Math.exp(-t * 165);
    out[i] *= smoothstep(0, 0.002, t) * (1 - smoothstep(4.3, (out.length - 1) / RATE, t));
    if (t < 0.16) rms += out[i] ** 2;
  }
  const gain = 0.48 / Math.sqrt(rms / (0.16 * RATE));
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

export function renderSampleBank(notes: NoteEvent[]) {
  const bank = new Map<number, ReturnType<typeof pluck>>();
  for (const n of notes) if (!bank.has(key(n))) bank.set(key(n), pluck(n));
  return bank;
}

export function createCues(
  engine: AudioEngine,
  bank: ReturnType<typeof renderSampleBank>,
  notes: NoteEvent[],
  bar: (n: number) => number,
  reduced = false,
) {
  const buffers = new Map([...bank].map(([id, data]) => [id, toAudioBuffer(engine.ctx, data, RATE)]));
  return notes.map((n) => ({
    time: n.time,
    play(when: number) {
      const tone = engine.playBuffer(buffers.get(key(n))!, when, {
        gain: 0.24 * n.velocity * (n.voice ? 0.95 : 1),
        pan: (n.voice ? -0.32 : 0.32) * (reduced ? 1 : Math.cos(exchange(n.time, bar))),
        cutoff: 1500 + 6100 * n.velocity ** 2,
      });
      tone.release(when + (n.release - n.time), n.bar === 22 ? 0.12 : 0.047);
    },
  }));
}
