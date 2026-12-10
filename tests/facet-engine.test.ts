import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createCamera } from '../src/works/0008-facet-engine/camera';
import { renderSampleBank } from '../src/works/0008-facet-engine/instrument';
import { CORE_RADIUS, buildLayout } from '../src/works/0008-facet-engine/layout';
import { RING_OUT, START_TIME, createMotion, separation } from '../src/works/0008-facet-engine/motion';
import { buildScore } from '../src/works/0008-facet-engine/score';

const score = buildScore();
const layout = buildLayout(score.notes);
const motion = createMotion(score, layout);

describe('Facet Engine', () => {
  it('matches all 88 bars of the source edition, including the articulated durations and grace notes', async () => {
    const micros = (v: number) => Math.round(v * 1e6);
    const events = score.notes.map((n) => `${micros(n.time)}:${n.midi}:${micros(n.duration)}:${n.voice}`).join('\n');
    // Independent reference derived from the Mutopia MIDI note-on/off events.
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(events));
    const digest = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(digest).toBe('b1761f4948a68b60a0c88ab9c3db45254c8d6b8d4bb9740119e128d94ebc288c');
    expect(score.notes).toHaveLength(1453);
    expect(score.end).toBeCloseTo(140.711, 3);
    expect(score.notes[0]).toMatchObject({ midi: 54, time: 0, bar: 1 });
    expect(score.notes.at(-1)).toMatchObject({ midi: 95, bar: 88 });
  });

  it('tiles eight faces with outward-facing panels and assigns all 68 pitches to different front panels', () => {
    expect(layout.facets).toHaveLength(200);
    expect(layout.byPitch.size).toBe(68);
    expect(new Set(layout.byPitch.values()).size).toBe(68);
    for (const facet of layout.facets) {
      expect(facet.center.dot(facet.normal)).toBeCloseTo(CORE_RADIUS / Math.sqrt(3), 10);
      expect(new Vector3(0, 0, 1).applyQuaternion(facet.orientation).distanceTo(facet.normal)).toBeLessThan(1e-9);
      if (facet.midi !== undefined) expect(facet.center.z).toBeGreaterThan(0);
    }
    expect(layout.byPitch.get(23)!.center.y).toBeLessThan(layout.byPitch.get(95)!.center.y);
  });

  it('brings each striker into contact at the exact onset of its assigned note', () => {
    for (const note of score.notes) {
      const facet = layout.byPitch.get(note.midi)!;
      expect(motion.getContact(facet, note.time).gap).toBe(0);
      expect(motion.getContact(facet, note.time).key).toBe(1);
      const before = motion.getContact(facet, note.time - 1e-5);
      const after = motion.getContact(facet, note.time + 1e-5);
      expect(Math.abs(before.impulse - after.impulse)).toBeLessThan(0.001);
      expect(motion.ripple(facet, note.time + 0.02)).toBeGreaterThan(0);
    }
  });

  it('delays propagation through the shell and closes it after the last chord', () => {
    const source = layout.byPitch.get(54)!;
    const second = layout.byPitch.get(66)!;
    const near = layout.facets.find((tile) => tile.id !== source.id && tile.id !== second.id &&
      tile.center.distanceTo(source.center) < 0.42 && tile.center.distanceTo(second.center) > 1.07)!;
    expect(near).toBeDefined();
    const travel = near.center.distanceTo(source.center) / 4.4;
    expect(motion.ripple(near, travel - 0.005)).toBe(0);
    expect(motion.ripple(near, travel + 0.04)).toBeGreaterThan(0);
    expect(motion.describe(START_TIME).expansion).toBe(0);
    expect(motion.describe(score.end + RING_OUT)).toEqual({ strain: 0, expansion: 0, unlock: 0 });
  });

  it('opens substantially wider in the rapid tutti and contracts again at the written retreat', () => {
    const largestOpening = (bar: number) => {
      const start = score.timeAtBar(bar);
      const end = score.timeAtBar(bar + 1);
      let peak = 0;
      for (let t = start; t < end; t += 0.012) peak = Math.max(peak, separation(motion.describe(t), 0, 0));
      return peak;
    };
    expect(largestOpening(71)).toBeGreaterThan(largestOpening(3) * 3.5);
    expect(largestOpening(85)).toBeLessThan(largestOpening(71) * 0.84);
    expect(largestOpening(88)).toBeGreaterThan(largestOpening(85) * 1.3);
  });

  it('uses a fixed camera under reduced motion and updates projection on rotation', () => {
    const rig = createCamera(score);
    const aspect = 390 / 844;
    rig.update(START_TIME, aspect, true);
    const opening = rig.camera.position.clone();
    rig.update(score.timeAtBar(71), aspect, true);
    expect(rig.camera.position.equals(opening)).toBe(true);
    rig.update(score.timeAtBar(71), 844 / 390, true);
    expect(rig.camera.aspect).toBe(844 / 390);
    expect(rig.camera.position.equals(opening)).toBe(false);
  });

  it('renders finite, deterministic samples with a smooth attack and tail', () => {
    const a = renderSampleBank([score.notes[0], score.notes.at(-1)!]);
    const b = renderSampleBank([score.notes[0], score.notes.at(-1)!]);
    for (const [midi, samples] of a) {
      expect(samples[0]).toBe(0);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(1e-6);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(samples.every((value, i) => value === b.get(midi)![i])).toBe(true);
    }
  });
});
