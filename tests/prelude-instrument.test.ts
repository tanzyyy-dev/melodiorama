import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../src/core/timeline/types';
import { createReverbImpulse } from '../src/core/audio/reverb';
import { ringLevel, synthesizeBar, synthesizeClick } from '../src/works/0001-spiral-carillon/instrument';

const SR = 22050;

function magnitudeAt(data: Float32Array, f: number, sr: number, from: number, len: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < len; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len);
    const a = (2 * Math.PI * f * (from + i)) / sr;
    re += data[from + i] * Math.cos(a) * w;
    im += data[from + i] * Math.sin(a) * w;
  }
  return Math.hypot(re, im);
}

describe('bar synthesis', () => {
  it('sounds at the notated pitch', () => {
    for (const midi of [36, 48, 60, 72, 81]) {
      const data = synthesizeBar(midi, SR);
      const f0 = midiToFrequency(midi);
      const len = Math.floor(SR * 0.4);
      const from = Math.floor(SR * 0.3);
      const at = magnitudeAt(data, f0, SR, from, len);
      // 半音上下よりも、正しい音高の成分がはるかに強い
      expect(at).toBeGreaterThan(5 * magnitudeAt(data, f0 * Math.pow(2, 1 / 12), SR, from, len));
      expect(at).toBeGreaterThan(5 * magnitudeAt(data, f0 / Math.pow(2, 1 / 12), SR, from, len));
    }
  });

  it('is finite, below full scale, decays to silence and has no click at the start', () => {
    for (const midi of [36, 55, 81]) {
      const d = synthesizeBar(midi, SR);
      let peak = 0;
      for (const v of d) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeLessThan(0.8);
      expect(Math.abs(d[0])).toBeLessThan(1e-3);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-4);
    }
  });

  it('is deterministic', () => {
    expect(synthesizeBar(64, SR)).toEqual(synthesizeBar(64, SR));
    expect(synthesizeClick(SR, 1)).toEqual(synthesizeClick(SR, 1));
  });

  it('visual ring level follows the note and its damper', () => {
    const note = { id: 0, time: 1, midi: 60, duration: 0.2, release: 2, velocity: 0.8, voice: 1, bar: 1, step: 0 };
    expect(ringLevel(note, 0.5)).toBe(0);
    expect(ringLevel(note, 1)).toBeCloseTo(0.8);
    expect(ringLevel(note, 1.5)).toBeLessThan(0.8);
    expect(ringLevel(note, 2.5)).toBeLessThan(ringLevel(note, 1.99) * 0.01);
  });
});

describe('reverb impulse', () => {
  it('is stereo, finite and decays', () => {
    const [l, r] = createReverbImpulse(SR, { seconds: 1.5 });
    expect(l.length).toBe(r.length);
    const energy = (a: Float32Array, from: number, to: number) => {
      let s = 0;
      for (let i = from; i < to; i++) s += a[i] * a[i];
      return s;
    };
    const q = Math.floor(l.length / 4);
    expect(energy(l, 0, q)).toBeGreaterThan(energy(l, 3 * q, 4 * q) * 50);
    expect(l).not.toEqual(r);
  });
});
