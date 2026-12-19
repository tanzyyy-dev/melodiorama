import { describe, expect, it } from 'vitest';
import { QUALITY_PROFILES } from '../src/core/render/quality';
import type { WorkSetupContext } from '../src/core/work';
import choir from '../src/works/0013-medusa-choir';
import { light } from '../src/works/0013-medusa-choir/instrument';
import { PEARL_RADIUS, THROAT, size, voiceMotion } from '../src/works/0013-medusa-choir/motion';
import { buildScore } from '../src/works/0013-medusa-choir/score';

const { notes, time, end } = buildScore();
const lines = size.map((_, i) => voiceMotion(notes, i));

describe('Medusa Choir', () => {
  it('preserves the pickup, descending chords, tie, triplet, silence and final cadence', () => {
    expect(buildScore().notes).toEqual(notes);
    expect(notes).toHaveLength(600);
    expect(notes.filter(n => !n.voice)).toHaveLength(79);
    expect(new Set(notes.map(n => n.bar)).size).toBe(26);
    const pitches = notes.map(n => n.midi);
    expect([Math.min(...pitches), Math.max(...pitches)]).toEqual([28, 84]);
    expect(notes[0].time).toBe(0);
    expect(notes.every((n, i) => n.time >= (notes[i-1]?.time ?? 0) && n.release > n.time)).toBe(true);
    const chord = (bar: number, step: number) =>
      notes.filter(n => n.bar === bar && n.step === step).map(n => n.midi);
    expect(chord(1, 0)).toEqual([71, 55, 59, 64]);
    expect(chord(3, 12)).toEqual([72, 53, 56, 62]);
    const tie = notes.find(n => n.bar === 8 && n.midi === 68)!;
    expect(tie.time + tie.duration).toBeCloseTo(time(9, 12));
    expect(notes.filter(n => n.bar === 12 && n.step >= 12).map(n => n.midi)).toEqual([74, 72, 71]);
    expect(notes.every(n => n.time < time(23, 24) || n.time >= time(24))).toBe(true);
    expect(chord(24, 8)).toEqual([63, 35, 42, 47, 51, 54, 59]);
    expect(chord(25, 0)).toEqual([64, 28, 40, 52, 55, 59]);
  });

  it('closes one throat at exactly each onset, then separates again even for grace notes', () => {
    const heights = new Map<number, number>();
    for (const n of notes) {
      const at = lines[n.voice];
      const s = at(n.time);
      expect(s.pitch).toBe(n.midi);
      expect(s.squeeze).toBe(1);
      expect(s.pearl + PEARL_RADIUS).toBeCloseTo(THROAT, 12);
      expect(at(n.time - 0.01).squeeze).toBeLessThan(1);
      expect(at(n.time + 0.01).squeeze).toBeLessThan(1);
      expect(light(n, n.time - 0.01)).toBe(0);
      expect(light(n, n.time + 0.05)).toBeGreaterThan(0);
      if (!n.voice) heights.set(n.midi, s.height);
    }
    const ordered = [...heights.keys()].sort((a,b) => a-b);
    expect(ordered.slice(1).every((n,i) => heights.get(n)! > heights.get(ordered[i])!)).toBe(true);
    for (const at of lines) {
      expect(at(end + 2).glow).toBe(0);
      expect(at(-4).glow).toBe(0);
      expect(at(time(24) - 0.5).glow).toBe(0);
    }
  });

  it('fixes the reduced-motion camera across all phrases and returns to the same pose on seek', () => {
    const work = choir.create({ quality: QUALITY_PROFILES[0], reducedMotion: true } as WorkSetupContext);
    const pose = (t: number) => {
      work.update({ t, reducedMotion: true, started: true, ambientTime: 0,
        viewport: { width: 390, height: 844, aspect: 390 / 844, pixelRatio: 1 } });
      work.camera.updateMatrixWorld();
      return work.camera.matrixWorld.toArray();
    };
    expect(pose(time(1))).toEqual(pose(time(17)));
    const now = lines[0](time(12));
    lines[0](end);
    expect(lines[0](time(12))).toEqual(now);
    work.dispose();
  });
});
