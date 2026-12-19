import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import { midiToFrequency } from '../../core/timeline/types';
import { envelope, makeRanks, tau } from './forks';
import type { Tone } from './score';

const RATE = 24000;

// 音叉の基音に箱の二・三倍音と短い高次曲げ成分を加える。
// 同じ音高を複数の声で使うときは、各箱の共鳴の違いで色を変える。
export function sample(midi: number, voice: number, duration: number) {
  const f = midiToFrequency(midi);
  const a = new Float32Array(Math.ceil(RATE * duration));
  const second = 0.12 + 0.17 * voice + 0.1 * Math.exp(-f / 210);
  const third = 0.09 + 0.054 * voice;
  const norm = 0.73 / Math.hypot(1, second, third);
  for (let i = 0; i < a.length; i++) {
    const t = i / RATE;
    const p = 2 * Math.PI * f * t;
    const box = second * Math.sin(2 * p) + third * Math.sin(3 * p);
    const start = 0.15 * Math.exp(-24 * t) * Math.sin(6.267 * p);
    a[i] = norm * envelope(t) * (Math.sin(p) + box + start);
  }
  return a;
}

const key = (n: Tone) => 128 * n.voice + n.midi;

export async function renderSampleBank(notes: Tone[]) {
  const bank = new Map<number, ReturnType<typeof sample>>();
  for (const n of notes) {
    if (bank.has(key(n))) continue;
    const seconds = Math.max(...notes.filter(m => key(n) === key(m)).map(m => m.duration + tau(m) * 8));
    bank.set(key(n), sample(n.midi, n.voice, seconds));
    if (bank.size % 5 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return bank;
}

export function createCues(engine: AudioEngine, bank: Awaited<ReturnType<typeof renderSampleBank>>, notes: Tone[]) {
  const buffers = new Map([...bank].map(([k, a]) => [k, toAudioBuffer(engine.ctx, a, RATE)]));
  const ranks = makeRanks(notes);
  return notes.map(n => ({
    time: n.time,
    play(when: number) {
      const x = ranks[n.voice].find(f => f.midi === n.midi)!.x;
      const tone = engine.playBuffer(buffers.get(key(n))!, when, {
        pan: x * 0.17,
        gain: 0.21 * n.velocity * (1 + n.voice * 0.046),
        cutoff: 1300 + 2900 * n.velocity ** 2,
      });
      tone.release(when + n.release - n.time, tau(n));
    },
  }));
}
