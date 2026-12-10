import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../src/core/timeline/types';
import { CameraRig } from '../src/works/0007-brass-aviary/camera';
import { renderSampleBank } from '../src/works/0007-brass-aviary/instrument';
import {
  AXLE_Y, BELLOWS_FLOOR, CONNECTING_ROD, CRANK_RADIUS, PUMP_Z, SPEED_OF_SOUND, START_TIME,
  buildPipes, createDrive, pumpPose, valveAperture, valveTravel,
} from '../src/works/0007-brass-aviary/organ';
import { buildScore } from '../src/works/0007-brass-aviary/score';

const score = buildScore();
const pipes = buildPipes(score.notes);

describe('Brass Aviary', () => {
  it('matches the complete source performance including the written repeats and volta endings', async () => {
    const microseconds = (seconds: number) => Math.round(seconds * 1e6);
    const data = score.notes.map((n) => `${microseconds(n.time)}:${n.midi}:${microseconds(n.duration)}`).join('\n');
    // Independent reference generated from the Mutopia MIDI and the repeat markings in its LilyPond edition.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
    const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    expect(hex).toBe('702f3917c2ddc09f1eaf4c77286b200e0eda05e3d845b0475b6db2a2bca99172');
    expect(score.notes).toHaveLength(2810);
    expect(score.notes[0]).toMatchObject({ time: 0, midi: 71 });
    expect(score.notes.at(-1)?.midi).toBe(81);
    expect(score.end).toBeCloseTo(212.511, 3);
  });

  it('tunes the two pipe ranks and leaves clearance between pipes and actuator collars', () => {
    expect(pipes).toHaveLength(44);
    for (const [index, pipe] of pipes.entries()) {
      const effective = pipe.length + pipe.radius * (pipe.stopped ? 0.6 : 1.2);
      expect(SPEED_OF_SOUND / ((pipe.stopped ? 4 : 2) * effective)).toBeCloseTo(midiToFrequency(pipe.midi), 8);
      for (const other of pipes.slice(index + 1).filter((other) => other.stopped === pipe.stopped)) {
        expect(other.length).toBeLessThan(pipe.length);
        expect(Math.abs(other.x - pipe.x)).toBeGreaterThan(Math.max(0.058, (pipe.radius + other.radius) * 1.12));
      }
    }
  });

  it('opens each valve at its scheduled note, then closes before the same pipe sounds again', () => {
    for (const pipe of pipes) for (const [index, note] of pipe.notes.entries()) {
      expect(note.release).toBeGreaterThan(note.time);
      expect(note.release).toBeLessThan(note.time + note.duration);
      const prev = pipe.notes[index - 1];
      const before = prev ? note.time - Math.min(0.001, (note.time - prev.release) * 0.2) : note.time - 0.001;
      expect(valveAperture(valveTravel(pipe, before))).toBe(0);
      expect(valveTravel(pipe, note.time)).toBeCloseTo(0.12, 8);
      expect(valveAperture(valveTravel(pipe, note.time + (note.release - note.time) * 0.7))).toBeCloseTo(1, 8);
      expect(valveTravel(pipe, note.release)).toBeCloseTo(1, 8);
    }
  });

  it('keeps both pump rods attached at a constant length across the whole crank cycle', () => {
    const drive = createDrive(score.end);
    expect(drive.angle(START_TIME)).toBe(0);
    expect(drive.pressure(START_TIME)).toBe(0);
    expect(drive.pressure(0)).toBe(1);
    expect(drive.angle(score.end + 2)).toBe(drive.angle(score.end + 6));
    expect(drive.pressure(score.end + 2.5)).toBe(0);
    for (let i = 0; i < 360; i++) {
      const angle = i * Math.PI / 180;
      const pose = pumpPose(angle);
      const opposite = pumpPose(angle + Math.PI);
      expect(Math.hypot(pose.pinY - AXLE_Y, pose.pinZ - PUMP_Z)).toBeCloseTo(CRANK_RADIUS, 10);
      expect(Math.hypot(pose.pinY - pose.headY, pose.pinZ - PUMP_Z)).toBeCloseTo(CONNECTING_ROD, 10);
      expect(pose.pinY + opposite.pinY).toBeCloseTo(AXLE_Y * 2, 10);
      expect(pose.headY - BELLOWS_FLOOR).toBeGreaterThan(0.19);
      expect(pose.headY).toBeLessThan(0.70);
    }
  });

  it('holds a fixed, aspect-correct camera for reduced motion', () => {
    const rig = new CameraRig(pipes, score.sectionTimes, score.end);
    const portrait = 390 / 844;
    rig.update(START_TIME, portrait, true);
    const position = rig.camera.position.toArray();
    const rotation = rig.camera.quaternion.toArray();
    rig.update(77, portrait, true);
    expect(rig.camera.position.toArray()).toEqual(position);
    expect(rig.camera.quaternion.toArray()).toEqual(rotation);
    expect(rig.camera.aspect).toBe(portrait);
    rig.update(77, 844 / 390, true);
    expect(rig.camera.aspect).toBe(844 / 390);
  });

  it('loops every pipe waveform at the same phase without a discontinuity', () => {
    for (const { tone } of renderSampleBank(pipes).values()) {
      const start = Math.round(tone.loopStart * 48000);
      const end = Math.round(tone.loopEnd * 48000);
      expect(tone.samples[0]).toBe(0);
      expect(tone.samples[start]).toBeCloseTo(tone.samples[end], 7);
      expect(tone.samples[start + 1]).toBeCloseTo(tone.samples[end + 1], 7);
      expect(tone.samples.every(Number.isFinite)).toBe(true);
    }
  });
});
