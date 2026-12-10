import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../src/core/timeline/types';
import { createCamera } from '../src/works/0009-sakura-automata/camera';
import { renderSampleBank } from '../src/works/0009-sakura-automata/instrument';
import {
  BOWED_TENSION, BOW_RADIUS, BOW_Y, CRANK_RADIUS, KOTO_FRONT, KOTO_PLUCK_Z, KOTO_STEP, KOTO_TENSION,
  START_TIME, buildPlan, pluckAt, pushAt, silkMass, soundingLength, stringAt,
} from '../src/works/0009-sakura-automata/motion';
import { buildScore } from '../src/works/0009-sakura-automata/score';

const score = buildScore();
const plan = buildPlan(score.notes, score.end);

function transcription(bar: number, voice: number) {
  const start = score.timeAtBar(bar);
  const eighth = (score.timeAtBar(bar + 1) - start) / 8;
  return score.notes.filter((note) => note.bar === bar && note.voice === voice).map((note) =>
    [Math.round((note.time - start) / eighth), note.midi, Math.round(note.duration / eighth)]);
}

describe('Sakura Automata', () => {
  it('retains the two staves and four-bar instrumental ending of the 1888 Sakura', () => {
    expect(score.notes.filter((note) => note.voice === 0)).toHaveLength(50);
    expect(score.notes.filter((note) => note.voice === 1)).toHaveLength(71);
    expect(transcription(1, 0)).toEqual([[0, 69, 2], [2, 69, 2], [4, 71, 4]]);
    expect(transcription(4, 0)).toEqual([[0, 69, 2], [2, 71, 1], [3, 69, 1], [4, 65, 4]]);
    expect(transcription(7, 1)).toEqual([[0, 81, 2], [2, 83, 2], [4, 84, 2], [6, 83, 2]]);
    expect(transcription(13, 0)).toEqual([[2, 64, 2], [4, 65, 4]]);
    expect(transcription(13, 1)).toEqual([[0, 74, 2], [2, 76, 2], [4, 77, 4]]);
    const coda = [15, 16, 17, 18];
    expect(coda.map((bar) => transcription(bar, 0))).toEqual([[], [], [], []]);
    expect(transcription(15, 1)).toEqual([[0, 64, 2], [0, 65, 2], [2, 76, 2], [4, 64, 2], [4, 65, 2], [6, 76, 2]]);
    expect(transcription(18, 1)).toEqual([[0, 52, 4], [0, 64, 4]]);
    expect(score.end).toBeCloseTo(66.8105, 3);
  });

  it('sets every stopped length and bows only the selected string at each onset', () => {
    for (const { note, stroke, finger } of plan.fingerings) {
      const pose = plan.fingerAt(note.time);
      const bow = plan.bowAt(note.time);
      expect(bow.gap).toBeCloseTo(0, 10);
      expect(pose.clearance).toBeCloseTo(0, 10);
      expect(pose.y).toBeCloseTo(finger.y, 10);
      expect(pose.y).toBeGreaterThan(BOW_Y + 0.12);
      expect(Math.sqrt(BOWED_TENSION / silkMass(stroke.string)) / (2 * soundingLength(stroke.string, note.midi)))
        .toBeCloseTo(midiToFrequency(note.midi), 10);
      for (let string = 0; string < 3; string++) {
        const point = stringAt(string, BOW_Y);
        const front = -point.x * Math.sin(pose.angle) + point.z * Math.cos(pose.angle);
        if (string === stroke.string) expect(front).toBeCloseTo(BOW_RADIUS, 10);
        else expect(front).toBeLessThan(BOW_RADIUS - 0.007);
      }
    }
  });

  it('takes the written slurs in the same bow stroke and stops bowing before the coda', () => {
    for (const [i, current] of plan.fingerings.entries()) {
      if (current.note.slur) {
        const previous = plan.fingerings[i - 1];
        expect(current.stroke).toBe(previous.stroke);
        expect(previous.release).toBe(current.note.time);
      }
    }
    expect(plan.strokes).toHaveLength(45);
    let last = -Infinity;
    for (let t = START_TIME; t < score.end + 3; t += 0.01) {
      const pose = plan.bowAt(t);
      expect(pose.crank).toBeGreaterThanOrEqual(last);
      expect(Math.abs(pose.slide)).toBeLessThanOrEqual(CRANK_RADIUS);
      last = pose.crank;
    }
    expect(plan.bowAt(score.timeAtBar(15)).pressure).toBe(0);
    expect(plan.driveAngle(score.end + 2)).toBe(plan.driveAngle(score.end + 5));
  });

  it('plucks every written koto note with the assigned claw and bends only the written upper semitone', () => {
    expect(plan.koto).toHaveLength(13);
    expect(plan.koto.flatMap((string) => string.notes)).toHaveLength(71);
    for (const [i, string] of plan.koto.entries()) {
      const length = KOTO_FRONT - string.bridge;
      expect(KOTO_PLUCK_Z).toBeGreaterThan(string.bridge);
      expect(Math.sqrt(KOTO_TENSION / string.massPerMeter) / (2 * length)).toBeCloseTo(midiToFrequency(string.midi), 10);
      if (i > 0) expect(string.x - plan.koto[i - 1].x).toBeCloseTo(KOTO_STEP, 10);
      for (const note of string.notes) {
        const pose = pluckAt(string, note.time);
        expect(pose.side).toBeCloseTo(0, 10);
        expect(pose.lift).toBeCloseTo(0, 10);
        const pressure = pushAt(string, note.time);
        expect(pressure).toBe(note.midi === string.midi ? 0 : 1);
      }
    }
  });

  it('renders finite bowed and plucked voices with a zero-amplitude onset and decayed tail', () => {
    const sample = renderSampleBank(score.notes.slice(0, 2));
    for (const waveform of [...sample.bows.values(), ...sample.koto.values()]) {
      expect(Math.abs(waveform[0])).toBe(0);
      expect(Math.abs(waveform.at(-1)!)).toBeLessThan(1e-6);
      expect(waveform.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps the entire apparatus in a stationary reduced-motion composition on either orientation', () => {
    const camera = createCamera(score);
    const portrait = 390 / 844;
    camera.update(START_TIME, portrait, true);
    const original = camera.cam.position.clone();
    camera.update(score.timeAtBar(16), portrait, true);
    expect(camera.cam.position.equals(original)).toBe(true);
    camera.update(score.timeAtBar(16), 844 / 390, true);
    expect(camera.cam.aspect).toBe(844 / 390);
    expect(camera.cam.position.equals(original)).toBe(false);
  });
});
