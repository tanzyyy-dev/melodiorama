import { describe, expect, it } from 'vitest';
import { createTempoMap } from '../src/core/timeline/tempo';
import { lastIndexAtOrBefore, midiToFrequency, noteNameToMidi } from '../src/core/timeline/types';

describe('tempo map', () => {
  it('converts steps and seconds both ways', () => {
    const map = createTempoMap(64, (s) => (s < 32 ? 0.25 : 0.5));
    expect(map.timeAt(0)).toBe(0);
    expect(map.timeAt(32)).toBeCloseTo(8);
    expect(map.timeAt(33)).toBeCloseTo(8.5);
    expect(map.timeAt(32.5)).toBeCloseTo(8.25);
    for (const t of [0, 1.3, 8, 9.99, 23.9]) expect(map.timeAt(map.stepAt(t))).toBeCloseTo(t, 9);
  });

  it('extrapolates outside the range (pre-roll and tail)', () => {
    const map = createTempoMap(4, () => 0.5);
    expect(map.timeAt(-2)).toBeCloseTo(-1);
    expect(map.timeAt(6)).toBeCloseTo(3);
    expect(map.stepAt(-1)).toBeCloseTo(-2);
  });

  it('does not accumulate rounding error over long pieces', () => {
    const map = createTempoMap(100000, () => 60 / 66 / 4);
    expect(map.timeAt(100000)).toBeCloseTo((100000 * 60) / 66 / 4, 6);
  });

  it('rejects invalid durations', () => {
    expect(() => createTempoMap(2, () => 0)).toThrow();
  });
});

describe('timeline helpers', () => {
  it('parses note names', () => {
    expect(noteNameToMidi('C4')).toBe(60);
    expect(noteNameToMidi('A4')).toBe(69);
    expect(noteNameToMidi('F#2')).toBe(42);
    expect(noteNameToMidi('Bb3')).toBe(58);
    expect(noteNameToMidi('C#5')).toBe(73);
    expect(() => noteNameToMidi('H2')).toThrow();
  });

  it('uses equal temperament at A4 = 440 Hz', () => {
    expect(midiToFrequency(69)).toBe(440);
    expect(midiToFrequency(60)).toBeCloseTo(261.626, 3);
  });

  it('binary searches the last index at or before t', () => {
    const ts = [0, 1, 1, 2, 5];
    expect(lastIndexAtOrBefore(ts, -1)).toBe(-1);
    expect(lastIndexAtOrBefore(ts, 1)).toBe(2);
    expect(lastIndexAtOrBefore(ts, 4.9)).toBe(3);
    expect(lastIndexAtOrBefore(ts, 9)).toBe(4);
  });
});
