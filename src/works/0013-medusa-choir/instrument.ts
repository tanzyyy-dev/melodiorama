import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';

const RATE = 24000;
const key = (n: NoteEvent) => n.midi + (n.voice === 0 ? 128 : 0);
export const releaseTau = (n: NoteEvent) => n.bar >= 23 ? 0.19 : n.voice ? 0.083 : 0.072;

// 短い母音「オ」と、長く歌う「ア」。口の開きと光量で同じ強弱を使う。
function breath(t: number, lead: boolean) {
  return smoothstep(0, lead ? 0.048 : 0.022, t) *
    (lead ? 0.66 + 0.34 * Math.exp(-t * 1.6) : 0.37 + 0.63 * Math.exp(-t * 3.8));
}

export function light(n: NoteEvent, t: number) {
  const dt = Math.max(0, t - n.release) / releaseTau(n);
  return dt >= 8 ? 0 : n.velocity * breath(t - n.time, !n.voice) * Math.exp(-dt);
}

function sing(n: NoteEvent, seconds: number) {
  const f = midiToFrequency(n.midi);
  const lead = !n.voice;
  const out = new Float32Array(Math.ceil(seconds * RATE));
  const formant = (hz: number, center: number, width: number) =>
    Math.exp(-0.5 * ((hz - center) / width) ** 2);
  const weights = Array.from({ length: Math.min(22, Math.floor(3600 / f)) }, (_, i) => {
    const hz = f * (i + 1);
    return ((i ? 0.24 : 1) + 1.65 * formant(hz, lead ? 780 : 480, 145)
      + 1.2 * formant(hz, lead ? 1240 : 860, 170) + 0.39 * formant(hz, 2530, 220)) / (i + 1);
  });
  const gain = 0.61 / Math.hypot(...weights);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // 倍音を sin((k+1)x) = 2 cos(x) sin(kx) - sin((k-1)x) で合成する。
    let previous = 0, current = Math.sin(phase), sample = 0;
    const twiceCos = 2 * Math.cos(phase);
    for (const weight of weights) {
      sample += weight * current;
      const next = twiceCos * current - previous;
      previous = current;
      current = next;
    }
    const vibrato = (lead ? 0.003 : 0.001) * smoothstep(0.13, 0.5, t) * Math.sin(30 * t);
    phase += 2 * Math.PI * f / RATE * (1 + vibrato - 0.009 * Math.exp(-68 * t));
    out[i] = sample * gain * breath(t, lead);
  }
  return out;
}

export async function renderSampleBank(notes: NoteEvent[]) {
  const bank = new Map<number, ReturnType<typeof sing>>();
  const lengths = new Map<number, number>();
  for (const n of notes) {
    lengths.set(key(n), Math.max(lengths.get(key(n)) ?? 0, n.release - n.time + 8 * releaseTau(n)));
  }
  for (const n of notes) {
    if (bank.has(key(n))) continue;
    bank.set(key(n), sing(n, lengths.get(key(n))!));
    if (bank.size % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return bank;
}

export function createCues(engine: AudioEngine, bank: Awaited<ReturnType<typeof renderSampleBank>>, notes: NoteEvent[]) {
  const buffers = new Map([...bank].map(([k, data]) => [k, toAudioBuffer(engine.ctx, data, RATE)]));
  return notes.map((n) => ({
    time: n.time,
    play(when: number) {
      const tone = engine.playBuffer(buffers.get(key(n))!, when, {
        gain: 0.32 * n.velocity * Math.min(1.15, (420 / midiToFrequency(n.midi)) ** 0.25),
        pan: [0, -0.48, 0, 0.48, -0.32, 0.32, 0][n.voice],
        cutoff: 1450 + 3600 * n.velocity ** 2,
      });
      tone.release(when + n.release - n.time, releaseTau(n));
    },
  }));
}
