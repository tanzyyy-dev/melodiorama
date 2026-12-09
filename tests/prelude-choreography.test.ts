import { describe, expect, it } from 'vitest';

/** 全曲を細かく走査するテスト (CI の遅い環境でも終わるように) */
const SWEEP = 120000;
import { ballState, buildChoreography, type Track } from '../src/works/0001-spiral-carillon/choreography';
import {
  BALL_R,
  BAR_END_R,
  BAR_THICKNESS,
  CASING_R,
  COLUMN_R,
  FLOOR_BALL_DY,
  GRAVITY,
  HOLE_R,
  HUB_R,
  barAngle,
  barInnerR,
  barLength,
  barY,
  contactPoint,
  floorY,
  gatePoint,
  nodeRadii,
  type Vec3,
} from '../src/works/0001-spiral-carillon/layout';
import { ARM_R, armY } from '../src/works/0001-spiral-carillon/scene/tower';
import { buildPreludeScore } from '../src/works/0001-spiral-carillon/score';

const score = buildPreludeScore().timeline;
const notes = score.notes;
const ch = buildChoreography(notes);
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const radial = (q: { x: number; z: number }) => Math.hypot(q.x, q.z);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const P = (): Vec3 => ({ x: 0, y: 0, z: 0 });

function state(track: Track, t: number) {
  const p = P();
  const v = P();
  const visible = ballState(ch, track, t, p, v);
  return { p, v, visible };
}

/** 単位質量あたりの力学的エネルギー (並進の運動エネルギー + 位置エネルギー) */
const energy = (s: { p: Vec3; v: Vec3 }) => 0.5 * (s.v.x ** 2 + s.v.y ** 2 + s.v.z ** 2) + GRAVITY * s.p.y;

describe('Spiral Carillon: every note is played by a falling ball', () => {
  it('strikes every note exactly once, with the ball on the right bar at the note time', () => {
    expect(ch.strikes.length).toBe(notes.length);
    for (const s of ch.strikes) {
      const { p } = state(s.track, s.note.time);
      expect(dist(p, contactPoint(s.note.midi))).toBeLessThan(1e-9);
    }
  });

  it('never runs out of balls: every magazine is ready at every release', () => {
    expect(ch.violations).toEqual([]);
  });

  it('releases each ball at rest from its tube, and it only falls until it hits the bar', { timeout: SWEEP }, () => {
    for (const s of ch.strikes) {
      const g = gatePoint(s.note.midi);
      const start = state(s.track, s.release);
      expect(dist(start.p, g)).toBeLessThan(1e-9);
      // 放される直前まで、弾倉の一番下で静止している
      const before = state(s.track, s.release - 0.01);
      expect(dist(before.p, g)).toBeLessThan(1e-9);
      let prevY = Infinity;
      for (let t = s.release; t <= s.note.time; t += 0.01) {
        const { p } = state(s.track, t);
        expect(p.y).toBeLessThanOrEqual(prevY + 1e-12);
        prevY = p.y;
      }
      expect(Math.hypot(s.impactOut.x, s.impactOut.y, s.impactOut.z)).toBeLessThan(Math.abs(s.impactIn.y));
    }
  });

  it('keeps each falling ball in its own bar plane, clear of its bar and its support arm', { timeout: SWEEP }, () => {
    for (const s of ch.strikes) {
      const m = s.note.midi;
      const a = barAngle(m);
      const [, rOut] = nodeRadii(m);
      for (let t = s.release; t <= s.hideAt; t += 0.004) {
        const { p } = state(s.track, t);
        expect(Math.abs(-p.x * Math.sin(a) + p.z * Math.cos(a))).toBeLessThan(1e-9);
        if (t <= s.note.time + 1e-3) continue;
        const r = radial(p);
        const y0 = barY(m) - BAR_THICKNESS / 2;
        const dr = Math.max(barInnerR(m) - r, 0, r - BAR_END_R);
        const dy = Math.max(y0 - p.y, 0, p.y - (y0 + BAR_THICKNESS));
        expect(Math.hypot(dr, dy)).toBeGreaterThanOrEqual(BALL_R - 1e-6);
        const da = Math.max(COLUMN_R - r, 0, r - rOut);
        expect(Math.hypot(da, p.y - armY(m))).toBeGreaterThan(BALL_R + ARM_R);
      }
    }
  });
});

describe('Spiral Carillon: the balls circulate as a physical machine', () => {
  it('keeps every ball on a continuous, gap-free timeline', { timeout: SWEEP }, () => {
    for (const tr of ch.tracks) {
      for (let i = 1; i < tr.segs.length; i++) {
        const a = tr.segs[i - 1];
        const b = tr.segs[i];
        expect(b.t0).toBe(a.t1);
        // 溜め (台座の内部) に隠れる・現れるとき以外は、位置が飛ばない
        if (a.k === 'hidden' || b.k === 'hidden') continue;
        const end = state(tr, b.t0 - 1e-7).p;
        const start = state(tr, b.t0).p;
        expect(dist(end, start)).toBeLessThan(1e-4);
      }
      expect(tr.segs[tr.segs.length - 1].t1).toBe(Infinity);
    }
  });

  it('never gains energy except where the lift raises it', { timeout: SWEEP }, () => {
    for (const tr of ch.tracks) {
      let prev = Infinity;
      for (const seg of tr.segs) {
        if (seg.k === 'lift' || seg.k === 'hidden') {
          prev = Infinity;
          continue;
        }
        const t1 = Number.isFinite(seg.t1) ? seg.t1 : seg.t0 + 1;
        for (const t of [seg.t0, (seg.t0 + t1) / 2, t1 - 1e-7]) {
          const e = energy(state(tr, t));
          expect(e).toBeLessThanOrEqual(prev + 1e-6);
          prev = e;
        }
      }
    }
  });

  it('keeps balls inside the casing, on or above the funnel, and clear of the lift hub', { timeout: SWEEP }, () => {
    for (const tr of ch.tracks) {
      for (let t = -5; t < 140; t += 0.02) {
        const { p, visible } = state(tr, t);
        if (!visible) continue;
        const r = radial(p);
        expect(r).toBeLessThanOrEqual(CASING_R - BALL_R + 1e-9);
        if (r >= HOLE_R) expect(p.y).toBeGreaterThanOrEqual(floorY(r) + FLOOR_BALL_DY - 1e-6);
        // 溜めの穴に落ちていく球は、中央の台にぶつからない
        if (p.y < floorY(HOLE_R) && r < HOLE_R) expect(r).toBeGreaterThanOrEqual(HUB_R + BALL_R);
      }
    }
  });

  it('never lets two balls overlap', () => {
    const n = ch.tracks.length;
    const ps = Array.from({ length: n }, P);
    const vis = new Array<boolean>(n);
    const cell = 2 * BALL_R;
    let worst = Infinity;
    for (let t = -5; t < 140; t += 0.01) {
      const grid = new Map<string, number[]>();
      for (let i = 0; i < n; i++) {
        vis[i] = ballState(ch, ch.tracks[i], t, ps[i]);
        if (!vis[i]) continue;
        const key = `${Math.floor(ps[i].x / cell)},${Math.floor(ps[i].y / cell)},${Math.floor(ps[i].z / cell)}`;
        const list = grid.get(key);
        if (list) list.push(i);
        else grid.set(key, [i]);
      }
      for (let i = 0; i < n; i++) {
        if (!vis[i]) continue;
        const cx = Math.floor(ps[i].x / cell);
        const cy = Math.floor(ps[i].y / cell);
        const cz = Math.floor(ps[i].z / cell);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++) {
              for (const j of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
                if (j > i) worst = Math.min(worst, dist(ps[i], ps[j]));
              }
            }
      }
    }
    expect(worst).toBeGreaterThanOrEqual(2 * BALL_R - 1e-6);
  }, SWEEP);

  it('refills every tube as many times as it releases', () => {
    for (const [midi, rel] of ch.releasesByMidi) {
      expect(ch.refillsByMidi.get(midi)!.length).toBe(rel.length);
    }
  });
});

describe('Spiral Carillon: instrument and clockwork', () => {
  it('tunes the bars by length: f · L² is constant (free-free bar)', () => {
    const k = hz(36) * barLength(36) ** 2;
    for (let m = 36; m <= 81; m++) {
      expect(hz(m) * barLength(m) ** 2).toBeCloseTo(k, 9);
      if (m > 36) expect(barLength(m)).toBeLessThan(barLength(m - 1));
    }
  });

  it('winds the key two turns, then lets it turn back slowly for as long as the machine runs', () => {
    expect(ch.keyAngle(-2.3)).toBeLessThan(-Math.PI * 3.9);
    const last = score.lastNoteTime;
    let prev = ch.keyAngle(0);
    for (let t = 0.5; t <= last; t += 0.5) {
      const a = ch.keyAngle(t);
      expect(a).toBeGreaterThan(prev);
      expect((a - prev) / 0.5).toBeLessThan(0.2);
      prev = a;
    }
    expect(ch.keyAngle(last + 12)).toBeCloseTo(0, 6);
  });
});
