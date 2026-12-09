import { describe, expect, it } from 'vitest';
import { clamp, createIntegralTable, lerp, mulberry32, smoothstep } from '../src/core/math';
import { ballisticAt, solveLaunch } from '../src/core/motion/ballistic';

describe('core math', () => {
  it('clamps, lerps and smoothsteps', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(lerp(2, 4, 0.25)).toBe(2.5);
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 2)).toBe(1);
  });

  it('produces a reproducible random sequence', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(xs);
    for (const x of xs) expect(x).toBeGreaterThanOrEqual(0);
  });

  it('integrates a speed curve as a pure function of time', () => {
    const f = createIntegralTable(0, 10, (t) => (t < 5 ? 1 : 2));
    expect(f(-1)).toBe(0);
    expect(f(5)).toBeCloseTo(5, 5);
    expect(f(7)).toBeCloseTo(9, 5);
    expect(f(100)).toBeCloseTo(15, 5);
  });
});

describe('ballistics', () => {
  it('arrives exactly at the target after the given duration', () => {
    const p0 = { x: 0, y: 1, z: 0 };
    const p1 = { x: 1, y: 0.5, z: -2 };
    const v0 = solveLaunch(p0, p1, 0.4, 30);
    const at = ballisticAt(p0, v0, 0.4, 30, { x: 0, y: 0, z: 0 });
    expect(at.x).toBeCloseTo(1, 12);
    expect(at.y).toBeCloseTo(0.5, 12);
    expect(at.z).toBeCloseTo(-2, 12);
    // 途中では放物線を描いて上に膨らむ
    const mid = ballisticAt(p0, v0, 0.2, 30, { x: 0, y: 0, z: 0 });
    expect(mid.y).toBeGreaterThan(0.75);
  });
});
