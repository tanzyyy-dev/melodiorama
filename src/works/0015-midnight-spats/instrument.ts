import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import { midiToFrequency } from '../../core/timeline/types';
import type { Step } from './score';

const RATE = 24000;
const TAU = Math.PI * 2;

// 薄い膜の短い非整数倍音と、駒の上の弦の残る音。靴底には二つの金具がある。
export function sample(midi: number) {
  const f = midiToFrequency(midi);
  const a = new Float32Array(Math.ceil(RATE * 2));
  const bass = 210 / (210 + f);
  const ring = 2.4 + f * 0.0037;
  for (let i = 0; i < a.length; i++) {
    const t = i / RATE;
    const p = TAU * f * t;
    const string =
      Math.sin(p) +
      (0.28 + 0.54 * bass) * Math.sin(2.0004 * p) * Math.exp(-3 * t) +
      (0.2 + 0.33 * bass) * Math.sin(3.002 * p) * Math.exp(-6 * t) +
      0.19 * Math.sin(4.007 * p) * Math.exp(-13 * t);
    const skin = (0.29 * Math.sin(1.594 * p) + 0.15 * Math.sin(2.14 * p)) * Math.exp(-22 * t);
    const tap = Math.sin(TAU * 1617 * t) * Math.cos(TAU * 783 * t) + 0.65 * Math.sin(TAU * 4311 * t);
    a[i] =
      0.44 * (1 - Math.exp(-930 * t)) * (string * Math.exp(-ring * t) + skin + 0.25 * tap * Math.exp(-100 * t));
  }
  return a;
}

export async function renderSampleBank(notes: Step[]) {
  const bank = new Map<number, ReturnType<typeof sample>>();
  for (const { midi } of notes) {
    if (bank.has(midi)) continue;
    bank.set(midi, sample(midi));
    if (bank.size % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return bank;
}

export function createCues(
  engine: AudioEngine,
  bank: Awaited<ReturnType<typeof renderSampleBank>>,
  notes: Step[],
) {
  const buffers = new Map([...bank].map(([k, v]) => [k, toAudioBuffer(engine.ctx, v, RATE)]));
  return notes.map((n) => ({
    time: n.time,
    play(when: number) {
      const handle = engine.playBuffer(buffers.get(n.midi)!, when, {
        gain: 0.23 * n.velocity * (n.midi > 80 ? 0.92 : 1),
        cutoff: 1900 + 5200 * n.velocity * n.velocity,
        pan: ((n.shoe % 4) - 1.5) * 0.16,
      });
      handle.release(when + n.release - n.time, n.voice ? 0.039 : 0.044);
    },
  }));
}
