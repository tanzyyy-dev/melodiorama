import { createTempoMap } from '../../core/timeline/tempo';
import type { NoteEvent } from '../../core/timeline/types';
import { BASS, SOURCE_END, TICKS_PER_QUARTER, TREBLE } from './score-data';

const PPQ = TICKS_PER_QUARTER;
const BPM = 126;
const REPEATS = [[0, 16], [16, 48], [48, 64], [64, 80], [80, 112], [112, 128], [128, 144], [144, 176]] as const;
const SECOND_ENDING = 192;
const ENDING_GRACE_TICK = SECOND_ENDING * PPQ - 33;

interface SourceNote {
  tick: number;
  length: number;
  midi: number;
  voice: number;
}

function readPart(lines: readonly string[], voice: number): SourceNote[] {
  return lines.flatMap((line, row) => line.split(' ').filter(Boolean).flatMap((event) => {
    const [start, duration, chord] = event.split(':');
    return chord.split('+').map((midi) => ({
      tick: row * 2 * PPQ + Number(start),
      length: Number(duration),
      midi: Number(midi),
      voice,
    }));
  }));
}

function dynamics(quarter: number): number {
  if (quarter >= 250) return 1;
  if (quarter >= 245) return 0.91;
  if (quarter >= 218 && quarter < 226) return 0.61;
  if ((quarter >= 48 && quarter < 64) || (quarter >= 112 && quarter < 128) || quarter >= 176) return 0.86;
  if ((quarter >= 24 && quarter < 32) || (quarter >= 152 && quarter < 160)) return 0.70;
  return 0.64;
}

export function buildScore() {
  const source = [...readPart(TREBLE, 0), ...readPart(BASS, 1)];
  const performance: (SourceNote & { velocity: number })[] = [];
  let cursor = 0;
  const copy = (from: number, to: number, lookBehind = 0, trimEnd = 0) => {
    for (const note of source) {
      if (note.tick < from * PPQ - lookBehind || note.tick >= to * PPQ - trimEnd) continue;
      // スラーだけを表示するための非表示の前打音。左手の装飾音は 2 番括弧に残す。
      if (note.tick === ENDING_GRACE_TICK && note.voice === 0) continue;
      const quarter = note.tick / PPQ;
      const beatWeight = note.tick % PPQ === 0 ? 1 : 0.92;
      performance.push({
        ...note,
        tick: note.tick + (cursor - from) * PPQ,
        velocity: dynamics(quarter) * beatWeight * (note.voice === 0 ? 1 : 0.77),
      });
    }
    cursor += to - from;
  };

  const sectionStarts = REPEATS.map(([from, to]) => {
    const start = cursor;
    copy(from, to);
    copy(from, to);
    return start;
  });
  sectionStarts.push(cursor);
  copy(176, 192, 0, 33);
  copy(176, 191);
  sectionStarts.push(cursor);
  copy(SECOND_ENDING, SOURCE_END, 33);

  // 32 分音符単位のテンポを補間。装飾音の細かい拍位置も同じ写像を通す。
  const endQuarter = cursor;
  const tempo = createTempoMap(endQuarter * 8, (step) => {
    const closing = Math.max(0, step / 8 - (endQuarter - 5)) / 5;
    return 60 / BPM / 8 * (1 + 0.17 * closing * closing);
  });
  const timeAt = (tick: number) => tempo.timeAt(tick / (PPQ / 8));

  performance.sort((a, b) => a.tick - b.tick || a.midi - b.midi || a.voice - b.voice);
  // 左右の手が同時に同じ音を指定しても、1 本の管では 1 音になる。
  const keys: typeof performance = [];
  for (const note of performance) {
    const previous = keys.at(-1);
    if (previous?.tick === note.tick && previous.midi === note.midi) {
      previous.length = Math.max(previous.length, note.length);
      previous.velocity = Math.max(previous.velocity, note.velocity);
    } else {
      keys.push(note);
    }
  }

  const notes: NoteEvent[] = Array(keys.length);
  const nextByPitch = new Map<number, number>();
  for (let i = keys.length - 1; i >= 0; i--) {
    const { tick, length, midi, velocity, voice } = keys[i];
    const time = timeAt(tick);
    const duration = timeAt(tick + length) - time;
    const guard = Math.min(0.016, duration * 0.22);
    const available = (nextByPitch.get(midi) ?? Infinity) - time;
    const held = Math.min(duration * (voice === 0 ? 0.94 : 0.84), available - Math.min(guard, available * 0.22));
    notes[i] = {
      id: i, time, duration, midi, velocity, voice,
      release: time + held,
      bar: Math.floor((tick + PPQ) / (2 * PPQ)) + 1,
      step: ((tick + PPQ) % (2 * PPQ)) / (PPQ / 4),
    };
    nextByPitch.set(midi, time);
  }
  return { notes, sectionTimes: sectionStarts.map((q) => timeAt(q * PPQ)), end: timeAt(endQuarter * PPQ) };
}
