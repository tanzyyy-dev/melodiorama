import { describe, expect, it } from 'vitest';
import { fitDistance, landscapeness, splineAt, visibleHeight } from '../src/core/render/framing';

describe('responsive framing', () => {
  it('fits the subject width on portrait screens and its height on landscape screens', () => {
    const subject = { width: 2.8, height: 4.4, depth: 1, fovDeg: 45 };
    const portrait = fitDistance({ ...subject, aspect: 390 / 844 });
    const landscape = fitDistance({ ...subject, aspect: 1280 / 720 });
    const tan = Math.tan((22.5 * Math.PI) / 180);
    // 縦長: 幅が収まる
    expect(2 * (portrait - 1) * tan * (390 / 844)).toBeCloseTo(2.8, 6);
    // 横長: 高さが収まる
    expect(visibleHeight(landscape - 1, 45)).toBeCloseTo(4.4, 6);
    expect(portrait).toBeGreaterThan(landscape);
  });

  it('maps aspect ratios to a 0..1 landscape weight', () => {
    expect(landscapeness(0.46)).toBe(0);
    expect(landscapeness(1.1)).toBeCloseTo(0.5);
    expect(landscapeness(2.2)).toBe(1);
  });

  it('interpolates keyframes smoothly and passes through them', () => {
    const ts = [0, 1, 3, 4];
    const vs = [0, 2, 1, 5];
    ts.forEach((t, i) => expect(splineAt(ts, vs, t)).toBeCloseTo(vs[i]));
    expect(splineAt(ts, vs, -5)).toBe(0);
    expect(splineAt(ts, vs, 9)).toBe(5);
    // 連続性: キーフレームの前後で大きく跳ばない
    expect(Math.abs(splineAt(ts, vs, 1.0001) - splineAt(ts, vs, 0.9999))).toBeLessThan(0.01);
  });
});
