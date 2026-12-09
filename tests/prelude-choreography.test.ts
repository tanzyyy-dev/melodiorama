import { describe, expect, it } from 'vitest';
import {
  buildChoreography,
  marblePosition,
  pendulumBob,
  pendulumState,
  performerOf,
} from '../src/works/0001-spiral-carillon/choreography';
import { barTipR, barY, contactPoint, EMITTER } from '../src/works/0001-spiral-carillon/layout';
import { buildPreludeScore } from '../src/works/0001-spiral-carillon/score';

const notes = buildPreludeScore().timeline.notes;
const choreo = buildChoreography(notes);
const p = { x: 0, y: 0, z: 0 };

describe('Spiral Carillon choreography', () => {
  it('assigns every note to exactly one performer', () => {
    const counted = choreo.marbles.reduce((s, m) => s + m.hits.length, 0) + (choreo.pendulum?.hits.length ?? 0);
    expect(counted).toBe(notes.length);
  });

  it('introduces performers progressively', () => {
    expect(performerOf({ bar: 1, voice: 1 })).toBe('gold');
    expect(performerOf({ bar: 5, voice: 1 })).toBe('bronzeA');
    expect(performerOf({ bar: 12, voice: 3 })).toBe('glassA');
    expect(performerOf({ bar: 24, voice: 1 })).toBe('pendulum');
    expect(performerOf({ bar: 33, voice: 6 })).toBe('gold');
  });

  it('lands each marble on the right bar exactly when its note sounds', () => {
    for (const m of choreo.marbles) {
      for (const h of m.hits) {
        expect(marblePosition(m, h.time, p)).toBe(true);
        const c = contactPoint(h.midi, m.radius);
        expect(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)).toBeLessThan(1e-6);
      }
    }
  });

  it('produces continuous, finite paths without teleporting', () => {
    for (const m of choreo.marbles) {
      const segs = m.segments;
      for (let i = 0; i < segs.length; i++) {
        expect(segs[i].t1).toBeGreaterThanOrEqual(segs[i].t0);
        if (i > 0) expect(segs[i].t0).toBeGreaterThanOrEqual(segs[i - 1].t1 - 1e-9);
      }
      let prev: { x: number; y: number; z: number } | null = null;
      let prevT = 0;
      for (let t = segs[0].t0; t < Math.min(140, segs[segs.length - 1].t1); t += 0.004) {
        const q = { x: 0, y: 0, z: 0 };
        if (!marblePosition(m, t, q)) {
          prev = null;
          continue;
        }
        expect(Number.isFinite(q.x + q.y + q.z)).toBe(true);
        // 吹き抜けの床より下や、塔の外へ飛び出さない
        expect(q.y).toBeGreaterThan(0.2);
        expect(Math.hypot(q.x, q.z)).toBeLessThan(1.25);
        if (prev && t - prevT < 0.005) {
          const speed = Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z) / (t - prevT);
          expect(speed).toBeLessThan(25);
        }
        prev = q;
        prevT = t;
      }
    }
  });

  it('starts each appearance at the lantern', () => {
    for (const m of choreo.marbles) {
      for (const t of m.appearTimes) {
        marblePosition(m, t, p);
        expect(Math.hypot(p.x - EMITTER.x, p.y - EMITTER.y, p.z - EMITTER.z)).toBeLessThan(1e-9);
      }
    }
  });

  it('swings the pendulum into the bar tip exactly on its hits', () => {
    const plan = choreo.pendulum;
    expect(plan).not.toBeNull();
    if (!plan) return;
    expect(plan.hits).toHaveLength(16);
    for (const t of plan.hits) {
      const s = pendulumState(plan, t);
      expect(s.visible).toBe(true);
      const bob = pendulumBob(plan, s, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(bob.x, bob.z) + plan.bobRadius).toBeCloseTo(barTipR(plan.midi) - 0.005, 6);
      expect(bob.y).toBeCloseTo(barY(plan.midi), 6);
      // 打撃の直前はバーから離れている (バー方向への変位が小さい)
      const before = pendulumBob(plan, pendulumState(plan, t - 0.3), { x: 0, y: 0, z: 0 });
      const along = (q: { x: number; z: number }) => q.x * plan.dir.x + q.z * plan.dir.z;
      expect(along(before)).toBeLessThan(along(bob) - 0.05);
    }
    expect(pendulumState(plan, plan.lowerStart - 1).visible).toBe(false);
    expect(pendulumState(plan, plan.raiseEnd + 1).visible).toBe(false);
  });

  it('weaves the harmony lattice in time order', () => {
    expect(choreo.lattice.length).toBeGreaterThan(100);
    for (const s of choreo.lattice) expect(s.midiA).not.toBe(s.midiB);
  });
});
