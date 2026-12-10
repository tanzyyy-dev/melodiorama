import { describe, expect, it } from 'vitest';
import { cardLook, pickRandom, snapTarget, wrapIndex, wrapOffset } from '../src/app/carousel';
import { WORKS } from '../src/works/registry';

describe('selector carousel', () => {
  it('places cards on a ring around the current position', () => {
    expect(wrapOffset(0, 0, 11)).toBe(0);
    expect(wrapOffset(1, 0, 11)).toBe(1);
    expect(wrapOffset(10, 0, 11)).toBe(-1);
    expect(wrapOffset(0, 10, 11)).toBe(1);
    expect(wrapOffset(3, 2.5, 11)).toBeCloseTo(0.5, 10);
    expect(wrapOffset(0, -1, 11)).toBe(1);
    for (let pos = -30; pos < 30; pos += 0.37) {
      for (let i = 0; i < 11; i++) {
        const o = wrapOffset(i, pos, 11);
        expect(o).toBeGreaterThanOrEqual(-5.5);
        expect(o).toBeLessThan(5.5);
      }
    }
    expect(wrapIndex(-1, 11)).toBe(10);
    expect(wrapIndex(23, 11)).toBe(1);
  });

  it('snaps to the nearest card, or one card along for a quick flick', () => {
    expect(snapTarget(0.3, 0, 0)).toBe(0);
    expect(snapTarget(0.7, 0, 0)).toBe(1);
    expect(snapTarget(0.2, 0, 2)).toBe(1);
    expect(snapTarget(-0.2, 0, -2)).toBe(-1);
    expect(snapTarget(1.6, 0, 0.5)).toBe(2);
  });

  it('never flings past more than one extra card, however fast the events arrive', () => {
    // 時刻の詰まったイベントで速度が桁外れになっても、離した位置から 1 枚以内で止まる
    expect(snapTarget(0.5, 0, 70)).toBe(1);
    expect(snapTarget(0.6, 0, 1e6)).toBe(2);
    expect(snapTarget(-0.5, 0, -70)).toBe(-1);
    expect(snapTarget(0.2, 0, 1e6)).toBe(1);
  });

  it('shows the centre card in full and fades the neighbours behind it', () => {
    const centre = cardLook(0);
    const side = cardLook(1);
    const far = cardLook(2);
    expect(centre.opacity).toBe(1);
    expect(side.opacity).toBeGreaterThan(0.3);
    expect(side.opacity).toBeLessThan(0.6);
    expect(far.opacity).toBeLessThan(side.opacity);
    expect(cardLook(3).opacity).toBe(0);
    expect(centre.z).toBeGreaterThan(side.z);
    expect(side.scale).toBeLessThan(centre.scale);
    expect({ ...cardLook(-1), x: 1 }).toEqual(side);
  });
});

describe('random play', () => {
  const ids = ['0001', '0002', '0003', '0004'];

  it('never repeats the current work and prefers works not yet played', () => {
    const played = new Set(['0001', '0002']);
    for (let r = 0; r < 1; r += 0.05) {
      const id = pickRandom(ids, played, '0003', () => r);
      expect(id).toBe('0004');
    }
    expect(pickRandom(ids, new Set(), '0001', () => 0)).toBe('0002');
  });

  it('starts a new round once every work has played', () => {
    const all = new Set(ids);
    const seen = new Set<string>();
    for (let r = 0; r < 1; r += 0.01) seen.add(pickRandom(ids, all, '0002', () => r));
    expect([...seen].sort()).toEqual(['0001', '0003', '0004']);
    expect(pickRandom(['0001'], new Set(['0001']), '0001', () => 0.5)).toBe('0001');
  });
});

describe('registry', () => {
  it('copies each work’s title, piece and composer for the selector', async () => {
    for (const entry of WORKS) {
      const work = await entry.load();
      expect(work.meta.id).toBe(entry.id);
      expect({ title: entry.title, piece: entry.piece, composer: entry.composer })
        .toEqual({ title: work.meta.title, piece: work.meta.piece, composer: work.meta.composer });
    }
  });
});
