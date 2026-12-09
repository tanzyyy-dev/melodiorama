import { describe, expect, it } from 'vitest';
import { BAR_COUNT, buildPreludeScore, parseChord, REGULAR_BARS } from '../src/works/0001-spiral-carillon/score';
import { HIGH_MIDI, LOW_MIDI } from '../src/works/0001-spiral-carillon/layout';

const score = buildPreludeScore();
const notes = score.timeline.notes;
const names = (bar: number) => notes.filter((n) => n.bar === bar).map((n) => n.midi);

describe('BWV 846 score data', () => {
  it('has 35 bars and the expected number of notes', () => {
    expect(BAR_COUNT).toBe(35);
    expect(REGULAR_BARS).toHaveLength(32);
    // 32 小節 × 16 + 2 小節 × 16 + 終止和音 5
    expect(notes).toHaveLength(32 * 16 + 2 * 16 + 5);
  });

  it('opens with the famous C major figure', () => {
    expect(names(1).slice(0, 8)).toEqual(parseChord('C4 E4 G4 C5 E5 G4 C5 E5'));
    expect(names(1).slice(8, 16)).toEqual(names(1).slice(0, 8));
  });

  it('keeps the harmony of landmark bars', () => {
    expect(new Set(names(12))).toEqual(new Set(parseChord('G3 Bb3 E4 G4 C#5')));
    expect(new Set(names(22))).toEqual(new Set(parseChord('F#2 C3 A3 C4 Eb4')));
    expect(new Set(names(24))).toEqual(new Set(parseChord('G2 F3 G3 B3 D4')));
    expect(names(35)).toEqual(parseChord('C2 C3 E4 G4 C5'));
  });

  it('every bar of the regular figure has 16 sixteenths with the bass on steps 0 and 8', () => {
    for (let bar = 1; bar <= 32; bar++) {
      const list = notes.filter((n) => n.bar === bar);
      expect(list.map((n) => n.step)).toEqual([...Array(16).keys()]);
      expect(list[0].voice).toBe(1);
      expect(list[8].voice).toBe(1);
    }
  });

  it('stays inside the instrument range', () => {
    for (const n of notes) {
      expect(n.midi).toBeGreaterThanOrEqual(LOW_MIDI);
      expect(n.midi).toBeLessThanOrEqual(HIGH_MIDI);
    }
  });

  it('is time-ordered with sane velocities and releases', () => {
    for (let i = 1; i < notes.length; i++) expect(notes[i].time).toBeGreaterThanOrEqual(notes[i - 1].time);
    for (const n of notes) {
      expect(n.velocity).toBeGreaterThan(0.3);
      expect(n.velocity).toBeLessThanOrEqual(1);
      expect(n.release).toBeGreaterThan(n.time);
      expect(n.duration).toBeGreaterThan(0);
    }
    expect(notes[0].time).toBe(0);
  });

  it('lasts about two minutes at ♩ = 66 with a final ritardando', () => {
    const last = score.timeline.lastNoteTime;
    expect(last).toBeGreaterThan(120);
    expect(last).toBeLessThan(135);
    const sixteenth = (b: number, s: number) => score.timeOf(b, s + 1) - score.timeOf(b, s);
    expect(sixteenth(5, 3)).toBeCloseTo(60 / 66 / 4, 6);
    expect(sixteenth(34, 14)).toBeGreaterThan(sixteenth(34, 0));
  });

  it('is deterministic (no random arrangement)', () => {
    expect(buildPreludeScore().timeline.notes).toEqual(notes);
  });
});
