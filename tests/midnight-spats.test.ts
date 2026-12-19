import { describe, expect, it } from 'vitest';
import { buildScore } from '../src/works/0015-midnight-spats/score';
import { choreography, layout } from '../src/works/0015-midnight-spats/dance';
import { sample } from '../src/works/0015-midnight-spats/instrument';

const { notes, time, end } = buildScore();
const dance = choreography(notes);

describe('Midnight Spats', () => {
  it('keeps all four strains and reads the printed octave instruction on the repeat of B', () => {
    expect(notes).toEqual(buildScore().notes);
    expect(notes.length).toBe(2621);
    expect(new Set(notes.map((n) => n.bar)).size).toBe(152);
    expect(
      notes.every(
        (n, i) => n.time >= (notes[i - 1]?.time ?? 0) && n.release > n.time && n.time + n.duration <= end + 1e-10,
      ),
    ).toBe(true);
    expect(Math.min(...notes.map((n) => n.midi))).toBe(29);
    expect(Math.max(...notes.map((n) => n.midi))).toBe(95);
    const chord = (b: number, s: number) => notes.filter((n) => n.bar === b && n.step === s).map((n) => n.midi);
    expect(chord(1, 0)).toEqual([86, 74]);
    expect(chord(37, 0)).toEqual([67, 76, 79, 36, 48]);
    expect(chord(53, 0)).toEqual([79, 88, 91, 36, 48]);
    expect(chord(68, 6)).toEqual([62]);
    expect(chord(152, 4)).toEqual([72, 76, 79, 84, 36, 48]);
    expect(time(152 * 8)).toBeCloseTo(226.587, 3);
  });

  it('touches down exactly once on every note, then clears the floor for the next tap', () => {
    for (const n of notes) {
      const at = dance[n.shoe];
      const contact = at(n.time);
      expect(contact.height).toBe(0);
      expect(contact.resonance).toBe(n.velocity);
      expect(at(n.time - 0.04).height).toBeGreaterThan(0);
      expect(at(n.time - 0.04).resonance).toBe(0);
      expect(Math.floor(n.shoe / 4)).toBe(n.voice);
      expect(contact).toEqual(at(n.time));
    }
    for (const [i, at] of dance.entries()) {
      const line = notes.filter((n) => n.shoe === i);
      expect(line.every((n, j) => !j || n.time >= line[j - 1].time + line[j - 1].duration - 1e-8)).toBe(true);
      expect(at(end).resonance).toBe(0);
    }
  });

  it('gives each shoe a separate place and keeps even the tilted toe above the stage', () => {
    for (const narrow of [true, false]) {
      const { marks } = layout(narrow);
      expect(new Set(marks.map((p) => [p.x, p.y, p.z].join())).size).toBe(8);
      for (const a of marks)
        for (const b of marks) {
          if (a !== b) expect(Math.abs(a.x - b.x) >= 2.47 || Math.abs(a.z - b.z) >= 3.11).toBe(true);
        }
    }
    for (const n of notes) {
      const { height, tilt, roll } = dance[n.shoe](n.time - 0.09);
      expect(height - 1.24 * Math.abs(Math.sin(tilt)) - 0.56 * Math.abs(Math.sin(roll))).toBeGreaterThanOrEqual(0);
    }
  });

  it('has a finite attack and a decaying resonator at both ends of the keyboard', () => {
    for (const midi of [29, 60, 95]) {
      const a = sample(midi);
      expect(a[0]).toBe(0);
      expect(a.every(Number.isFinite)).toBe(true);
      const power = (i: number) => a.slice(i, i + 2400).reduce((sum, x) => sum + x * x, 0);
      expect(power(0)).toBeGreaterThan(4);
      expect(power(24000)).toBeLessThan(power(0) * 0.02);
    }
  });
});
