import { describe, expect, it } from 'vitest';
import { noteNameToMidi } from '../src/core/timeline/types';
import {
  BAR_COUNT,
  ENDING_1,
  ENDING_2,
  SECTION_A,
  VOICE_BASS,
  VOICE_CHORD,
  VOICE_MELODY,
  buildGymnopedieScore,
  parseVoice,
} from '../src/works/0002-lantern-lake/score';

const score = buildGymnopedieScore();
const notes = score.timeline.notes;
const midis = (s: string) => s.split(/\s+/).map(noteNameToMidi);
const inBar = (bar: number, voice?: number) => notes.filter((n) => n.bar === bar && (voice === undefined || n.voice === voice));
const melodyOf = (from: number, to: number) => notes.filter((n) => n.voice === VOICE_MELODY && n.bar >= from && n.bar <= to).map((n) => n.midi);

describe('Gymnopédie No. 1 score data', () => {
  it('unfolds both passes into 78 bars of 3/4', () => {
    expect(BAR_COUNT).toBe(78);
    for (const sec of [SECTION_A, ENDING_1, ENDING_2]) {
      const bars = sec === SECTION_A ? 31 : 8;
      for (const text of [sec.melody, sec.chords, sec.bass, sec.inner]) expect(parseVoice(text).endBeat).toBe(bars * 3);
    }
    expect(Math.max(...notes.map((n) => n.bar))).toBe(78);
    expect(notes).toHaveLength(455);
  });

  it('opens with the famous melody over alternating G and D', () => {
    expect(melodyOf(5, 8)).toEqual(midis('F#5 A5 G5 F#5 C#5 B4 C#5 D5 A4'));
    expect(inBar(1, VOICE_BASS).map((n) => n.midi)).toEqual(midis('G2'));
    expect(inBar(2, VOICE_BASS).map((n) => n.midi)).toEqual(midis('D2'));
    expect(inBar(1, VOICE_CHORD).map((n) => n.midi)).toEqual(midis('B3 D4 F#4'));
    expect(inBar(2, VOICE_CHORD).map((n) => n.midi)).toEqual(midis('A3 C#4 F#4'));
    // F#4 は 4 小節保持される
    const held = notes.find((n) => n.voice === VOICE_MELODY && n.bar === 9)!;
    expect(held.midi).toBe(noteNameToMidi('F#4'));
    expect(held.duration).toBeCloseTo(score.timeOf(13, 0) - score.timeOf(9, 0), 9);
  });

  it('plays bars 1-31 twice with the same notes', () => {
    const sig = (n: (typeof notes)[number], offset: number) => `${n.bar - offset}:${n.step}:${n.voice}:${n.midi}`;
    const first = notes.filter((n) => n.bar <= 31).map((n) => sig(n, 0));
    const second = notes.filter((n) => n.bar >= 40 && n.bar <= 70).map((n) => sig(n, 39));
    expect(second).toEqual(first);
  });

  it('ends the first pass in D major and the piece in D minor', () => {
    expect(melodyOf(32, 37)).toEqual(midis('G5 F#5 B4 A4 B4 C#5 D5 E5 C#5 D5 E5 F#4'));
    expect(melodyOf(71, 76)).toEqual(midis('G5 F5 B4 C5 F5 E5 D5 C5 E5 D5 C5 F4'));
    expect(inBar(39).map((n) => n.midi).sort((a, b) => a - b)).toEqual(midis('D2 A2 D3 D4 F#4 A4 D5'));
    expect(inBar(78).map((n) => n.midi).sort((a, b) => a - b)).toEqual(midis('D2 A2 D3 D4 F4 A4 D5'));
  });

  it('is time-ordered, with valid releases and velocities', () => {
    for (let i = 1; i < notes.length; i++) expect(notes[i].time).toBeGreaterThanOrEqual(notes[i - 1].time);
    for (const n of notes) {
      expect(n.release).toBeGreaterThan(n.time);
      expect(n.velocity).toBeGreaterThan(0);
      expect(n.velocity).toBeLessThanOrEqual(1);
    }
    expect(notes[0].time).toBe(0);
  });

  it('puts every bass note on a downbeat except the inner voice of bar 37', () => {
    for (const n of notes.filter((x) => x.voice === VOICE_BASS)) {
      if (n.step !== 0) expect([37, 76]).toContain(n.bar);
    }
  });

  it('is deterministic', () => {
    const again = buildGymnopedieScore().timeline.notes;
    expect(again).toEqual(notes);
  });
});
