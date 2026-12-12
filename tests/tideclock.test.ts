import { describe, expect, it } from 'vitest';
import { renderSampleBank } from '../src/works/0012-tideclock/instrument';
import { bead, exchange, orbit, pearl, performer } from '../src/works/0012-tideclock/motion';
import { buildScore } from '../src/works/0012-tideclock/score';

describe('Tideclock — BWV 772', () => {
  const { notes, bar } = buildScore();
  const parts = [0, 1].map((v) => notes.filter((n) => n.voice === v));

  it('preserves both entries, the tie across bars 15–16 and the rolled cadence', () => {
    expect(buildScore().notes).toEqual(notes);
    expect(parts.map((p) => p.length)).toEqual([240, 218]);
    expect(parts.map((p) => [Math.min(...p.map((n) => n.midi)), Math.max(...p.map((n) => n.midi))])).toEqual([
      [60, 84],
      [36, 70],
    ]);
    expect(new Set(notes.map((n) => n.bar)).size).toBe(22);
    expect(notes[0].time).toBe(0);
    for (let i = 0; i < 7; i++) {
      expect(parts[1][i].step).toBe(parts[0][i].step + 8);
      expect(parts[1][i].midi).toBe(parts[0][i].midi - 12);
    }
    const tied = parts[0].find((n) => n.bar === 15 && n.step === 8)!;
    expect(tied.time + tied.duration).toBeGreaterThan(bar(16));
    expect(notes.slice(-5).map((n) => n.midi)).toEqual([36, 48, 64, 67, 72]);
    expect(
      notes.every(
        (n, i) => n.release > n.time && n.velocity > 0 && n.velocity <= 1 && (!i || n.time >= notes[i - 1].time),
      ),
    ).toBe(true);
    expect(exchange(bar(7), bar)).toBe(Math.PI);
    expect(exchange(bar(15), bar)).toBe(2 * Math.PI);
  });

  it('touches the snout at each onset, never before, and fits the pearl and ripple pool', () => {
    for (const part of parts) {
      const pose = performer(part);
      for (const n of part) {
        const hit = pearl(n, n.time);
        expect(hit).toEqual({ x: orbit, y: bead });
        expect(pose(n.time).retreat).toBe(0);
        expect(pose(n.time).pulse).toBe(n.velocity);
        for (let j = 1; j <= 145; j++) {
          const t = n.time - j * 0.01;
          expect(pearl(n, t).y + pose(t).retreat).toBeGreaterThan(bead);
        }
        expect(part.filter((m) => m.time >= n.time && m.time <= n.time + 2.45).length).toBeLessThanOrEqual(16);
      }
    }
  });

  it('renders finite plucks with silent endpoints and matched attack levels', () => {
    for (const samples of renderSampleBank(notes).values()) {
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(Math.abs(samples[0]) + Math.abs(samples[samples.length - 1])).toBe(0);
      const attack = samples.subarray(0, 5120);
      expect(Math.sqrt(attack.reduce((a, x) => a + x * x, 0) / attack.length)).toBeCloseTo(0.48, 5);
    }
  });
});
