import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import { mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';

const RATE = 32000;
const key = (n: NoteEvent) => n.midi + 128 * n.voice;

// 上声は複弦の銀線、低声は太い絹弦。撥く位置で倍音の節が変わる。
function pluck({ midi, voice }: NoteEvent) {
  const f = midiToFrequency(midi);
  const tau = 1.25 * (220 / f) ** .36;
  const out = new Float32Array(RATE * 5);
  const noise = mulberry32(midi);
  for (let h = 1; h <= 15; h++) {
    const hz = h * f * Math.sqrt(1 + .000038 * (h * h - 1));
    if (hz > 13000) break;
    const amplitude = Math.sin(h * (voice ? .72 : .51)) / h ** 1.53;
    const decay = Math.exp(-(1 + .24 * (h - 1) ** 1.55) / (tau * RATE));
    const phase = hz * 2 * Math.PI / RATE;
    let level = amplitude;
    for (let i = 0; i < out.length && Math.abs(level) > .00001; i++) {
      const p = i * phase;
      out[i] += level * (voice ? Math.sin(p) : .63 * Math.sin(p) + .37 * Math.sin(p * 1.00165));
      level *= decay;
    }
  }
  let rms = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] += (noise() - .5) * .13 * Math.exp(-t * 165);
    out[i] *= smoothstep(0, .002, t) * (1 - smoothstep(4.3, 5, t));
    if (t < .16) rms += out[i] ** 2;
  }
  const gain = .48 / Math.sqrt(rms / (.16 * RATE));
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

export function renderSampleBank(notes: NoteEvent[]) {
  const bank = new Map<number, ReturnType<typeof pluck>>();
  for (const n of notes) if (!bank.has(key(n))) bank.set(key(n), pluck(n));
  return bank;
}

export function createCues(engine: AudioEngine, bank: ReturnType<typeof renderSampleBank>, notes: NoteEvent[]) {
  const buffers = new Map([...bank].map(([id, data]) => [id, toAudioBuffer(engine.ctx, data, RATE)]));
  return notes.map(n => ({
    time: n.time,
    play(when: number) {
      const tone = engine.playBuffer(buffers.get(key(n))!, when, {
        gain: .24 * n.velocity * (n.voice ? .95 : 1),
        pan: n.voice ? -.32 : .32,
        cutoff: 1500 + 6100 * n.velocity ** 2,
      });
      tone.release(when + (n.release - n.time), n.bar === 22 ? .12 : .047);
    },
  }));
}
