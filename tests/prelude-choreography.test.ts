import { describe, expect, it } from 'vitest';
import {
  ballPosition,
  buildChoreography,
  hammerAngle,
  hammerHead,
  performerOf,
  type BallFlight,
} from '../src/works/0001-spiral-carillon/choreography';
import {
  BAR_END_R,
  CASING_R,
  BAR_THICKNESS,
  GRAVITY,
  GUTTER_INNER_R,
  GUTTER_Y,
  barAngle,
  barCenterR,
  barLength,
  barTopY,
  barInnerR,
  barY,
  nodeRadii,
  contactPoint,
  gatePoint,
} from '../src/works/0001-spiral-carillon/layout';
import { buildPreludeScore } from '../src/works/0001-spiral-carillon/score';

const notes = buildPreludeScore().timeline.notes;
const choreo = buildChoreography(notes);
const p = { x: 0, y: 0, z: 0 };
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const radial = (q: { x: number; z: number }) => Math.hypot(q.x, q.z);

/** 数値微分で速度を求め、単位質量あたりの力学的エネルギーを返す */
function energyAt(f: BallFlight, t: number): number {
  const h = 1e-4;
  const a = { x: 0, y: 0, z: 0 };
  const b = { x: 0, y: 0, z: 0 };
  ballPosition(f, t - h, a);
  ballPosition(f, t + h, b);
  const v2 = ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2) / (2 * h) ** 2;
  return 0.5 * v2 + GRAVITY * (a.y + b.y) / 2;
}

describe('Spiral Carillon choreography', () => {
  it('assigns every note to exactly one performer', () => {
    expect(choreo.balls.length + (choreo.hammer?.hits.length ?? 0)).toBe(notes.length);
    const hammerNotes = notes.filter((n) => performerOf(n) === 'hammer');
    expect(new Set(hammerNotes.map((n) => n.midi)).size).toBe(1);
  });

  it('drops each ball onto the right bar exactly when its note sounds', () => {
    for (const f of choreo.balls) {
      expect(ballPosition(f, f.note.time, p)).toBe(true);
      const c = contactPoint(f.midi);
      expect(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)).toBeLessThan(1e-9);
    }
  });

  it('only lets balls fall: released at rest from the tube, never rising before impact', () => {
    for (const f of choreo.balls) {
      ballPosition(f, f.release, p);
      const g = gatePoint(f.midi);
      expect(Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z)).toBeLessThan(1e-9);
      expect(g.y).toBeGreaterThan(contactPoint(f.midi).y);
      let prevY = Infinity;
      for (let t = f.release; t <= f.note.time; t += 0.01) {
        ballPosition(f, t, p);
        expect(p.y).toBeLessThanOrEqual(prevY + 1e-12);
        prevY = p.y;
      }
      expect(f.impactIn.y).toBeLessThan(0);
    }
  });

  it('never gains energy: every bounce loses some, gravity does the rest', () => {
    const speed = (v: { x: number; y: number; z: number }) => Math.hypot(v.x, v.y, v.z);
    for (const f of choreo.balls) {
      expect(speed(f.impactOut)).toBeLessThan(speed(f.impactIn));
      let prev = Infinity;
      for (const s of f.segments) {
        if (s.rest) continue;
        const e = energyAt(f, (s.t0 + s.t1) / 2);
        expect(e).toBeLessThanOrEqual(prev + 1e-3);
        prev = e;
      }
    }
  });

  it('keeps each ball in its own bar plane, outside the bars and inside the casing', () => {
    for (const f of choreo.balls) {
      const a = barAngle(f.midi);
      for (let t = f.release; t <= f.end; t += 0.005) {
        ballPosition(f, t, p);
        // 鉄球は自分のバーを含む鉛直面の中だけを動くので、他のバーや管に触れない
        expect(Math.abs(-p.x * Math.sin(a) + p.z * Math.cos(a))).toBeLessThan(1e-9);
        expect(radial(p)).toBeLessThanOrEqual(CASING_R - f.radius + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(GUTTER_Y + f.radius - 1e-9);
        // 打撃のあと、バーにも、その下の支持レールにもめり込まない
        if (t > f.note.time + 1e-3) {
          const r = radial(p);
          const y0 = barY(f.midi) - BAR_THICKNESS / 2;
          const dr = Math.max(barInnerR(f.midi) - r, 0, r - BAR_END_R);
          const dy = Math.max(y0 - p.y, 0, p.y - (y0 + BAR_THICKNESS));
          expect(Math.hypot(dr, dy)).toBeGreaterThanOrEqual(f.radius - 1e-6);
          for (const nr of nodeRadii(f.midi)) {
            expect(Math.hypot(r - nr, p.y - (y0 - 0.022))).toBeGreaterThan(f.radius + 0.016);
          }
        }
      }
      // 必ず樋の中に着地する
      const land = f.segments[f.segments.length - 1].p0;
      expect(radial(land) - f.radius).toBeGreaterThanOrEqual(GUTTER_INNER_R);
    }
  });

  it('tunes the bars by length: f · L² is constant (free-free bar)', () => {
    const k = hz(36) * barLength(36) ** 2;
    for (let m = 36; m <= 81; m++) {
      expect(hz(m) * barLength(m) ** 2).toBeCloseTo(k, 9);
      if (m > 36) expect(barLength(m)).toBeLessThan(barLength(m - 1));
    }
  });

  it('lets the hammer fall under gravity onto the centre of its bar on every hit', () => {
    const h = choreo.hammer;
    expect(h).not.toBeNull();
    if (!h) return;
    for (const t of h.hits) {
      expect(hammerAngle(h, t)).toBeCloseTo(0, 9);
      hammerHead(h, 0, p);
      expect(p.y - h.headRadius).toBeCloseTo(barTopY(h.midi), 9);
      expect(radial(p)).toBeCloseTo(barCenterR(h.midi), 9);
      // 放してからの角度は経過時間の 2 乗で減る (等加速度)
      const A = h.liftAngle;
      const T = h.fallTime;
      expect(hammerAngle(h, t - T)).toBeCloseTo(A, 9);
      expect(hammerAngle(h, t - T / 2)).toBeCloseTo(A * 0.75, 9);
    }
    for (let t = h.deployStart - 1; t < h.retractEnd + 1; t += 0.003) {
      expect(hammerAngle(h, t)).toBeGreaterThanOrEqual(-1e-12);
    }
  });

  it('weaves the harmony lattice in time order', () => {
    expect(choreo.lattice.length).toBeGreaterThan(50);
    for (let i = 1; i < choreo.lattice.length; i++) {
      expect(choreo.lattice[i].time).toBeGreaterThanOrEqual(choreo.lattice[i - 1].time);
    }
  });
});
