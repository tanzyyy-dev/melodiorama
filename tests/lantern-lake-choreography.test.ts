import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  MOTE_FLIGHT,
  START_TIME,
  buildChoreography,
  dropHeight,
  motePosition,
  rippleFront,
} from '../src/works/0002-lantern-lake/choreography';
import { envelope } from '../src/works/0002-lantern-lake/instrument';
import { DROP_FALL, DROP_TOP, RING_R, SKY_R, bellPosition } from '../src/works/0002-lantern-lake/layout';
import { buildGymnopedieScore } from '../src/works/0002-lantern-lake/score';

const score = buildGymnopedieScore();
const notes = score.timeline.notes;
const last = score.timeline.lastNoteTime;
const ch = buildChoreography(notes);

describe('Lantern Lake choreography (fantasy space, synchronised to the score)', () => {
  it('the light spirit touches each star bell exactly when its note sounds', () => {
    const p = new Vector3();
    for (const n of ch.melody) {
      ch.spirit(n.time, p);
      expect(p.distanceTo(bellPosition(n.midi))).toBeLessThan(1e-9);
      expect(ch.spiritPresence(n.time)).toBe(1);
    }
  });

  it('every drop of moonlight reaches the lake exactly at its bass note', () => {
    expect(ch.drops).toHaveLength(ch.bass.length);
    for (const d of ch.drops) {
      expect(dropHeight(d, d.time)).toBeCloseTo(0, 12);
      expect(dropHeight(d, d.time - DROP_FALL)).toBeCloseTo(DROP_TOP, 12);
      // 落ちている間は下がり続ける
      let prev = Infinity;
      for (let u = 0; u <= 1; u += 0.05) {
        const y = dropHeight(d, d.time - DROP_FALL + u * DROP_FALL)!;
        expect(y).toBeLessThanOrEqual(prev);
        prev = y;
      }
    }
  });

  it('every chord is lit by the ripple of an earlier drop, arriving at the lantern ring on time', () => {
    for (const n of ch.chords) {
      const r = ch.ripples.filter((x) => x.lights !== null && Math.abs(x.lights - n.time) < 0.1);
      expect(r).toHaveLength(1);
      expect(r[0].t0).toBeLessThan(n.time);
      // 和音の分散 (最大 0.09 秒) のぶんだけ波頭が進んでいてよい
      expect(Math.abs(rippleFront(r[0], n.time) - RING_R)).toBeLessThan(0.25);
      expect(rippleFront(r[0], r[0].lights!)).toBeCloseTo(RING_R, 9);
    }
    // 1 つの波紋が灯す和音は 1 つまで
    const lit = ch.ripples.filter((r) => r.lights !== null).map((r) => r.lights);
    expect(new Set(lit).size).toBe(lit.length);
  });

  it('the spirit moves smoothly and never dips into the lake', () => {
    const [a, b] = ch.spiritSpan;
    const p = new Vector3();
    const q = new Vector3();
    ch.spirit(a, q);
    const dt = 1 / 120;
    let maxSpeed = 0;
    for (let t = a + dt; t <= b; t += dt) {
      ch.spirit(t, p);
      maxSpeed = Math.max(maxSpeed, p.distanceTo(q) / dt);
      expect(p.y).toBeGreaterThan(0.5);
      q.copy(p);
    }
    expect(maxSpeed).toBeLessThan(25);
  });

  it('every lantern light rises into a star that stays in the sky', () => {
    expect(ch.motes).toHaveLength(ch.chords.length);
    const p = new Vector3();
    for (const m of ch.motes) {
      expect(motePosition(m, m.depart - 0.01, p)).toBeNull();
      expect(motePosition(m, m.depart, p)!.distanceTo(m.from)).toBeLessThan(1e-9);
      expect(motePosition(m, m.depart + MOTE_FLIGHT, p)!.distanceTo(m.to)).toBeLessThan(1e-9);
      expect(motePosition(m, m.depart + MOTE_FLIGHT + 50, p)!.distanceTo(m.to)).toBeLessThan(1e-9);
      expect(m.to.length()).toBeCloseTo(SKY_R, 6);
      expect(m.to.y).toBeGreaterThan(0);
      // 響き終える (または最後の和音の響きの途中) まで灯籠を離れない
      expect(m.depart).toBeGreaterThan(m.note.time);
    }
    // 終わりまでにすべて空に着く
    expect(Math.max(...ch.motes.map((m) => m.depart + MOTE_FLIGHT))).toBeLessThan(last + 14);
  });

  it('lights follow the same envelope as the sound', () => {
    for (const n of [ch.melody[0], ch.chords[0], ch.bass[0]]) {
      expect(envelope(n, n.time - 0.01)).toBe(0);
      expect(envelope(n, n.time + 0.2)).toBeGreaterThan(0);
      // 止音のあとは速く消える
      expect(envelope(n, n.release + 2)).toBeLessThan(envelope(n, n.release) * 0.01 + 1e-9);
    }
  });

  it('is a pure function of time', () => {
    const times = [START_TIME, 3, 50.5, 120.25, last + 5];
    const first = times.map((t) => [ch.spirit(t).toArray(), ch.waterHeight(1.2, -0.7, t)]);
    const shuffled = [...times].reverse().map((t) => [ch.spirit(t).toArray(), ch.waterHeight(1.2, -0.7, t)]).reverse();
    expect(shuffled).toEqual(first);
    expect(buildChoreography(notes).spirit(77.7).toArray()).toEqual(ch.spirit(77.7).toArray());
  });

  it('the lake is still before the first drop', () => {
    for (const t of [START_TIME, -1, -0.001]) expect(ch.waterHeight(RING_R, 0, t)).toBe(0);
  });
});
