import { describe, expect, it } from 'vitest';
import { synthesize, synthesizeAir, timbre } from '../src/works/0002-lantern-lake/instrument';
import { VOICE_BASS, VOICE_CHORD, VOICE_MELODY } from '../src/works/0002-lantern-lake/score';

const SR = 16000;
const rms = (a: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i] * a[i];
  return Math.sqrt(s / (to - from));
};

describe('Lantern Lake timbres', () => {
  const cases: [number, number][] = [
    [VOICE_MELODY, 64],
    [VOICE_MELODY, 81],
    [VOICE_CHORD, 48],
    [VOICE_CHORD, 74],
    [VOICE_BASS, 33],
    [VOICE_BASS, 55],
  ];

  it('renders finite, deterministic waveforms with headroom', () => {
    for (const [v, m] of cases) {
      const a = synthesize(v, m, SR);
      expect(a.length).toBe(Math.ceil(timbre(v, m).seconds * SR));
      let peak = 0;
      for (const x of a) {
        expect(Number.isFinite(x)).toBe(true);
        peak = Math.max(peak, Math.abs(x));
      }
      expect(peak).toBeLessThan(0.6);
      expect(synthesize(v, m, SR)).toEqual(a);
    }
  });

  it('levels each tone to its voice target and fades to silence', () => {
    for (const [v, m] of cases) {
      const a = synthesize(v, m, SR);
      expect(rms(a, 0, SR / 2)).toBeCloseTo(timbre(v, m).target, 3);
      expect(Math.abs(a[a.length - 1])).toBeLessThan(1e-4);
    }
  });

  it('the lanterns bloom softly while bells and drops strike', () => {
    expect(timbre(VOICE_CHORD, 60).attack).toBeGreaterThan(timbre(VOICE_MELODY, 72).attack * 3);
    expect(timbre(VOICE_BASS, 40).attack).toBeLessThan(0.01);
  });

  it('the prelude air is quiet and starts and ends in silence', () => {
    const a = synthesizeAir(SR);
    expect(Math.abs(a[0])).toBeLessThan(1e-6);
    expect(Math.abs(a[a.length - 1])).toBeLessThan(1e-3);
    expect(rms(a, 0, a.length)).toBeLessThan(0.05);
  });
});
