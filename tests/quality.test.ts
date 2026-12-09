import { describe, expect, it } from 'vitest';
import { FrameBudget, estimateQuality } from '../src/core/render/quality';

describe('quality', () => {
  it('starts phones at medium or low quality and desktops at high', () => {
    expect(estimateQuality({ hardwareConcurrency: 8, deviceMemory: 8, coarsePointer: true, shortSide: 390 })).toBe(1);
    expect(estimateQuality({ hardwareConcurrency: 4, deviceMemory: 3, coarsePointer: true, shortSide: 360 })).toBe(0);
    expect(estimateQuality({ hardwareConcurrency: 8, coarsePointer: false, shortSide: 900 })).toBe(2);
    expect(estimateQuality({ hardwareConcurrency: 2, coarsePointer: false, shortSide: 900 })).toBe(0);
    expect(estimateQuality({ coarsePointer: false, shortSide: 900, forced: 0 })).toBe(0);
  });

  it('asks to degrade only after sustained slow frames', () => {
    const b = new FrameBudget(1000 / 45);
    let degraded = false;
    for (let i = 0; i < 100; i++) degraded ||= b.sample(16);
    expect(degraded).toBe(false);
    for (let i = 0; i < 400 && !degraded; i++) degraded = b.sample(40);
    expect(degraded).toBe(true);
    // 外れ値 (タブ復帰時の長いフレーム) は無視する
    const c = new FrameBudget();
    for (let i = 0; i < 500; i++) expect(c.sample(5000)).toBe(false);
  });
});
