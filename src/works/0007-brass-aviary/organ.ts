import { createIntegralTable, lerp, smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, midiToFrequency, type NoteEvent } from '../../core/timeline/types';

export const START_TIME = -4;
export const SPEED_OF_SOUND = 343;
export const VALVE_STROKE = 0.083;
export const CRANK_RADIUS = 0.085;
export const CONNECTING_ROD = 0.31;
export const AXLE_Y = 0.92;
export const BELLOWS_FLOOR = 0.32;
export const PUMP_X = [-0.94, 0.94] as const;
export const PUMP_Z = 0.32;

export interface Pipe {
  readonly midi: number;
  readonly stopped: boolean;
  readonly length: number;
  readonly radius: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly notes: readonly NoteEvent[];
  readonly starts: readonly number[];
}

export function buildPipes(notes: readonly NoteEvent[]): Pipe[] {
  const byPitch = new Map<number, NoteEvent[]>();
  for (const note of notes) {
    const group = byPitch.get(note.midi) ?? [];
    group.push(note);
    byPitch.set(note.midi, group);
  }

  return [true, false].flatMap((stopped) => [...byPitch.keys()].sort((a, b) => a - b)
    .filter((midi) => (midi < 60) === stopped)
    .map((midi, i) => {
      const group = byPitch.get(midi)!;
      const f = midiToFrequency(midi);
      const radius = Math.min(stopped ? 0.064 : 0.046, (stopped ? 0.068 : 0.047) * (f / (stopped ? 74 : 262)) ** -0.32);
      // 開口端補正。閉管は開口が 1 つ、開管は両端が開口とみなす。
      const length = SPEED_OF_SOUND / ((stopped ? 4 : 2) * f) - (stopped ? 0.6 : 1.2) * radius;
      return {
        midi, stopped, length, radius,
        x: (i % 2 === 0 ? 1 : -1) * Math.floor((i + 1) / 2) * (stopped ? 0.153 : 0.108),
        y: stopped ? 2.06 : 1.49,
        z: stopped ? -0.30 : 0.47,
        notes: group, starts: group.map((n) => n.time),
      };
    }));
}

const VALVE_SEAT = 0.12;
const TAKE_UP = 0.018;

export function valveTravel(pipe: Pipe, t: number): number {
  const i = lastIndexAtOrBefore(pipe.starts, t);
  const note = pipe.notes[i];
  const next = pipe.notes[i + 1];
  if (next && t >= next.time - TAKE_UP) {
    const previousClose = note ? note.release + Math.min(0.050, (next.time - note.release) * 0.55) : -Infinity;
    const lift = smoothstep(Math.max(next.time - TAKE_UP, previousClose), next.time, t);
    if (t >= previousClose) return VALVE_SEAT * lift;
  }
  if (!note) return 0;
  const span = note.release - note.time;
  const close = Math.min(0.050, ((next?.time ?? Infinity) - note.release) * 0.55);
  const attack = smoothstep(note.time, note.time + Math.min(0.024, span * 0.6), t);
  return lerp(VALVE_SEAT, 1, attack) * (1 - smoothstep(note.release, note.release + close, t));
}

export function valveAperture(travel: number): number {
  return Math.max(0, (travel - VALVE_SEAT) / (1 - VALVE_SEAT));
}

export function createDrive(end: number) {
  const angle = createIntegralTable(START_TIME, end + 1.2, (t) =>
    2 * Math.PI * 0.94 * smoothstep(START_TIME + 0.30, -1.4, t) *
    (1 - smoothstep(end - 0.2, end + 1.2, t)), 0.01);
  return {
    angle,
    pressure: (t: number) => smoothstep(START_TIME + 0.65, -0.08, t) *
      (1 - smoothstep(end, end + 2.5, t)),
  };
}

export function pumpPose(angle: number) {
  const pinY = AXLE_Y + CRANK_RADIUS * Math.cos(angle);
  const pinZ = PUMP_Z + CRANK_RADIUS * Math.sin(angle);
  const headY = pinY - Math.sqrt(CONNECTING_ROD ** 2 - (pinZ - PUMP_Z) ** 2);
  return { pinY, pinZ, headY };
}
