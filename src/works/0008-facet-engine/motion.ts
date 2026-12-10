import { lerp, smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, type NoteEvent } from '../../core/timeline/types';
import type { Facet, buildLayout } from './layout';
import type { buildScore } from './score';

export const START_TIME = -4.2;
export const RING_OUT = 5.8;
const RIPPLE_SPEED = 4.4;
const MAX_SOURCE_DISTANCE = 1.07;

interface Pulse {
  time: number;
  power: number;
}

function envelope(age: number, attack: number, decay: number): number {
  return smoothstep(0, attack, age) * (1 - smoothstep(attack, decay, age));
}

function timeline(pulses: Pulse[], ageLimit: number, rise: number) {
  pulses.sort((a, b) => a.time - b.time);
  const times = pulses.map((pulse) => pulse.time);
  return {
    times,
    at(t: number) {
      const end = lastIndexAtOrBefore(times, t);
      let value = 0;
      for (let i = end; i >= 0 && t - times[i] < ageLimit; i--) {
        const pulse = pulses[i];
        value = Math.max(value, pulse.power * envelope(t - pulse.time, rise, ageLimit));
      }
      return value;
    },
  };
}

export function createMotion(score: ReturnType<typeof buildScore>, layout: ReturnType<typeof buildLayout>) {
  const strikes = new Map<number, NoteEvent[]>();
  const arrivals: Pulse[][] = layout.facets.map(() => []);
  const chords = new Map<number, Pulse>();

  for (const note of score.notes) {
    const source = layout.byPitch.get(note.midi)!;
    const samePitch = strikes.get(note.midi) ?? [];
    samePitch.push(note);
    strikes.set(note.midi, samePitch);
    const power = note.velocity;
    const chord = chords.get(note.time);
    if (chord) chord.power += power * power;
    else chords.set(note.time, { time: note.time, power: power * power });
    for (const tile of layout.facets) {
      const distance = tile.center.distanceTo(source.center);
      if (distance > MAX_SOURCE_DISTANCE) continue;
      const attenuated = 1 - distance / MAX_SOURCE_DISTANCE;
      arrivals[tile.id].push({
        time: note.time + distance / RIPPLE_SPEED,
        power: power * attenuated ** 1.7,
      });
    }
  }

  const ringMotion = timeline([...chords.values()].map(({ time, power }) =>
    ({ time, power: Math.min(1, Math.sqrt(power) * 0.68) })), 1.15, 0.14);
  const ripples = arrivals.map((pulses) => timeline(pulses, 0.76, 0.081));
  const byPitch = new Map([...strikes].map(([midi, notes]) => [
    midi, timeline(notes.map((note) => ({ time: note.time, power: note.velocity })), 0.68, 0.080),
  ]));
  const develop = score.timeAtBar(34);
  const faster = score.timeAtBar(50);
  const apex = score.timeAtBar(71);
  const retreat = score.timeAtBar(84);
  const close = score.timeAtBar(88);

  function describe(t: number) {
    const tension = 0.13 + 0.31 * smoothstep(develop, faster, t) +
      0.56 * smoothstep(faster, apex, t) - 0.83 * smoothstep(retreat - 0.38, retreat + 1.85, t) +
      0.83 * smoothstep(retreat + 2.1, close, t);
    const release = 1 - smoothstep(close + 0.75, score.end + 3.4, t);
    const power = ringMotion.at(t);
    return {
      strain: tension * release,
      expansion: Math.min(1.14, power * (0.16 + 0.98 * tension)) * release,
      unlock: smoothstep(START_TIME + 0.2, -0.14, t) * release,
    };
  }

  function getContact(tile: Facet, t: number) {
    const track = tile.midi === undefined ? undefined : byPitch.get(tile.midi);
    if (!track) return { impulse: 0, gap: 0.20, key: 0 };
    const i = lastIndexAtOrBefore(track.times, t);
    const age = t - (track.times[i] ?? -Infinity);
    const until = (track.times[i + 1] ?? Infinity) - t;
    const near = Math.min(age, until);
    return {
      impulse: track.at(t),
      // 押し子と発音面の間隔。発音の瞬間だけ 0 になる。
      gap: 0.20 * smoothstep(0, 0.13, near),
      key: 1 - smoothstep(0.018, 0.20, near),
    };
  }

  return {
    describe,
    getContact,
    ripple(tile: Facet, t: number) { return ripples[tile.id].at(t); },
  };
}

export type Motion = ReturnType<typeof createMotion>;
export type FrameMotion = ReturnType<Motion['describe']>;

export function separation(frame: FrameMotion, local: number, ripple: number): number {
  return frame.expansion * 0.68 + local * lerp(0.59, 1.10, frame.strain) +
    ripple * lerp(0.14, 0.51, frame.strain);
}
