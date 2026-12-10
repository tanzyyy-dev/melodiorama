import { createIntegralTable, lerp, smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, midiToFrequency, noteNameToMidi } from '../../core/timeline/types';
import { KOTO_TUNING, type BowNote } from './score';

export const START_TIME = -4.2;
export const TAIL = 6.0;
export const BOWED_X = -0.42;
export const PIVOT_Z = 0.205;
export const BRIDGE_Y = 0.88;
export const NUT_Y = 2.56;
export const BOW_Y = 1.025;
export const BRIDGE_RADIUS = 0.118;
export const NUT_RADIUS = 0.061;
export const CRANK_RADIUS = 0.285;
export const CRANK_X = -1.15;
export const CRANK_Y = 0.17;
export const CRANK_Z = 0.76;
export const KOTO_X = 0.64;
export const KOTO_Z = -0.18;
export const KOTO_STRING_Y = 0.38;
export const KOTO_FRONT = 1.14;
export const KOTO_BACK = -1.17;
export const KOTO_PLUCK_Z = 0.89;
export const KOTO_STEP = 0.063;
export const BOW_RADIUS = stringRadiusAt(BOW_Y);

const OPEN = ['A3', 'D4', 'G4'].map(noteNameToMidi);
const ANGLES = [-0.39, 0, 0.39];
const PRESS = 0.10;
const LEAD = 0.024;

export function stringRadiusAt(y: number): number {
  return lerp(BRIDGE_RADIUS, NUT_RADIUS, (y - BRIDGE_Y) / (NUT_Y - BRIDGE_Y));
}

export function stringAt(string: number, y: number) {
  const a = ANGLES[string];
  const r = stringRadiusAt(y);
  return { x: Math.sin(a) * r, y, z: Math.cos(a) * r };
}

export function fingerPosition(string: number, midi: number) {
  const ratio = midiToFrequency(OPEN[string]) / midiToFrequency(midi);
  return stringAt(string, lerp(BRIDGE_Y, NUT_Y, ratio));
}

export function soundingLength(string: number, midi: number): number {
  const end = fingerPosition(string, midi);
  const bridge = stringAt(string, BRIDGE_Y);
  return Math.hypot(end.x - bridge.x, end.y - bridge.y, end.z - bridge.z);
}

export function openPitch(string: number): number {
  return OPEN[string];
}

export function silkMass(string: number): number {
  const open = openPitch(string);
  return BOWED_TENSION / (2 * soundingLength(string, open) * midiToFrequency(open)) ** 2;
}

export interface BowStroke {
  readonly time: number;
  readonly end: number;
  readonly index: number;
  readonly string: number;
}

interface Fingering {
  readonly note: BowNote;
  readonly stroke: BowStroke;
  readonly finger: ReturnType<typeof fingerPosition>;
  readonly release: number;
}

export interface KotoString {
  readonly midi: number;
  readonly x: number;
  readonly bridge: number;
  readonly massPerMeter: number;
  readonly notes: readonly BowNote[];
  readonly times: readonly number[];
}

export const kotoOpenPitch = (midi: number) => midi === 84 ? 83 : midi;
export const KOTO_TENSION = 72;
export const BOWED_TENSION = 47;

export function buildPlan(notes: readonly BowNote[], end: number) {
  const bowed = notes.filter((note) => note.voice === 0);
  const groups: BowNote[][] = [];
  for (const note of bowed) {
    if (note.slur) groups.at(-1)!.push(note);
    else groups.push([note]);
  }

  const strokes: BowStroke[] = [];
  const fingerings = groups.flatMap((group, index): Fingering[] => {
    const low = Math.min(...group.map((note) => note.midi));
    const string = lastIndexAtOrBefore(OPEN, low);
    const stroke = { time: group[0].time, end: group.at(-1)!.release, index, string };
    strokes.push(stroke);
    return group.map((note, i) => ({
      note, stroke, finger: fingerPosition(string, note.midi),
      release: group[i + 1]?.time ?? note.release,
    }));
  });

  const strokeStarts = strokes.map((stroke) => stroke.time - LEAD);
  const noteStarts = fingerings.map((entry) => entry.note.time);
  const koto = KOTO_TUNING.map((midi, index): KotoString => {
    const length = 1.88 * (midiToFrequency(KOTO_TUNING[0]) / midiToFrequency(midi)) ** 0.40;
    const events = notes.filter((note) => note.voice === 1 && kotoOpenPitch(note.midi) === midi);
    return {
      midi, x: (index - 6) * KOTO_STEP,
      bridge: KOTO_FRONT - length,
      massPerMeter: KOTO_TENSION / (2 * length * midiToFrequency(midi)) ** 2,
      notes: events, times: events.map((note) => note.time),
    };
  });

  const driveAngle = createIntegralTable(START_TIME, end + 0.30, (t) => 4.7 *
    smoothstep(START_TIME + 0.4, -0.8, t) * (1 - smoothstep(end - 0.30, end + 0.30, t)), 0.02);

  function bowAt(t: number) {
    const active = strokes[lastIndexAtOrBefore(strokeStarts, t)];
    const next = strokes[(active?.index ?? -1) + 1];
    const travel = active ? smoothstep(active.time - LEAD, active.end, t) : 0;
    const crank = Math.PI * ((active?.index ?? 0) + travel);
    const settle = active ? 1 - smoothstep(active.end, active.end + 0.073, t) : 0;
    const prepare = next ? smoothstep(next.time - PRESS, next.time, t) : 0;
    const hold = active ? smoothstep(active.time - PRESS, active.time, t) * settle : 0;
    const pressure = Math.max(hold, prepare);
    return { crank, slide: Math.cos(crank) * CRANK_RADIUS, pressure, gap: (1 - pressure) * 0.094 };
  }

  function fingerAt(t: number) {
    const i = lastIndexAtOrBefore(noteStarts, t);
    const current = fingerings[i];
    const next = fingerings[i + 1];
    const from = current ?? next;
    const sameBow = current && current.stroke === next?.stroke;
    const preposition = next ? smoothstep(sameBow ? next.note.time - 0.037 :
      Math.max(current?.release ?? -1.08, next.note.time - 0.39), next.note.time, t) : 0;
    const string = from.stroke.string;
    const toward = next?.stroke.string ?? string;
    const target = next?.finger ?? from.finger;
    const down = current ? 1 - smoothstep(current.release, current.release + 0.045, t) : 0;
    const ready = next ? smoothstep(next.note.time - 0.045, next.note.time, t) : 0;
    const release = Math.max(down, ready);
    return {
      angle: lerp(-ANGLES[string], -ANGLES[toward], preposition),
      x: lerp(from.finger.x, target.x, preposition),
      y: lerp(from.finger.y, target.y, preposition),
      z: lerp(from.finger.z, target.z, preposition),
      clearance: (1 - release) * 0.091,
      string,
      last: current?.note,
    };
  }

  return { strokes, fingerings, koto, driveAngle, bowAt, fingerAt };
}

export function pluckAt(string: KotoString, t: number) {
  const i = lastIndexAtOrBefore(string.times, t);
  const note = string.notes[i];
  const next = string.notes[i + 1];
  const age = t - (note?.time ?? -Infinity);
  const until = (next?.time ?? Infinity) - t;
  const returnAt = smoothstep(0.045, 0.121, age);
  const pre = 1 - smoothstep(0, 0.094, until);
  const resting = { side: -0.026 + 0.026 * pre, lift: (1 - pre) * 0.035 };
  if (age > 0.121) return resting;
  return {
    side: lerp(0.023 * smoothstep(0, 0.031, age), resting.side, returnAt),
    lift: lerp(0.052 * smoothstep(0.011, 0.061, age), resting.lift, returnAt),
  };
}

export const BEND_LEAD = 0.125;

export function pushAt(string: KotoString, t: number): number {
  if (string.midi !== 83) return 0;
  const index = lastIndexAtOrBefore(string.times, t);
  let depth = 0;
  for (const i of [index, index + 1]) {
    const note = string.notes[i];
    if (!note || note.midi === string.midi) continue;
    const next = string.notes[i + 1];
    const back = Math.min(note.release, (next?.time ?? Infinity) - BEND_LEAD);
    depth = Math.max(depth, smoothstep(note.time - BEND_LEAD, note.time, t) *
      (1 - smoothstep(back, back + BEND_LEAD, t)));
  }
  return depth;
}
