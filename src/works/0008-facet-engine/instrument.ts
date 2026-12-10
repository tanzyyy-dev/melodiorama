import type { AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { lerp, mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';

const RATE = 32000;

export function renderSampleBank(notes: readonly NoteEvent[]) {
  return new Map([...new Set(notes.map((note) => note.midi))].map((midi) => {
    const f = midiToFrequency(midi);
    const weight = smoothstep(44, 94, midi);
    const bodyTail = lerp(1.0, 0.36, weight);
    const length = Math.ceil(RATE * (bodyTail * 3.1 + 0.20));
    const samples = new Float32Array(length);
    const noise = mulberry32(midi * 71059);
    const modes = [
      { ratio: 1, amp: lerp(0.22, 0.58, smoothstep(26, 55, midi)), tail: 1 },
      { ratio: 2, amp: lerp(0.56, 0.23, smoothstep(32, 70, midi)), tail: 0.61 },
      { ratio: 3, amp: lerp(0.29, 0.08, weight), tail: 0.39 },
      { ratio: 4.06, amp: 0.11, tail: 0.17 },
      { ratio: 5.39, amp: 0.13, tail: 0.14 },
      { ratio: 8.11, amp: 0.061, tail: 0.072 },
    ].filter((mode) => f * mode.ratio < RATE * 0.44);
    let previous = 0;
    for (let i = 0; i < length; i++) {
      const t = i / RATE;
      const air = 0.67 * previous + 0.33 * (noise() * 2 - 1);
      const tick = (air - previous) * 0.28 * Math.exp(-t / 0.017);
      previous = air;
      let sum = 0;
      for (const [j, mode] of modes.entries()) {
        sum += mode.amp * Math.sin(2 * Math.PI * f * mode.ratio * t + j * 0.39) *
          Math.exp(-t / (bodyTail * mode.tail));
      }
      samples[i] = (sum + tick) * smoothstep(0, lerp(0.009, 0.004, weight), t) *
        (1 - smoothstep(length / RATE - 0.10, length / RATE, t));
    }
    return [midi, samples] as const;
  }));
}

export function createCues(engine: AudioEngine, bank: ReturnType<typeof renderSampleBank>,
  notes: readonly NoteEvent[], panForPitch: ReadonlyMap<number, number>): AudioCue[] {
  const buffers = new Map([...bank].map(([midi, data]) => {
    const buffer = engine.ctx.createBuffer(1, data.length, RATE);
    buffer.copyToChannel(data, 0);
    return [midi, buffer];
  }));

  return notes.map((note) => ({
    time: note.time,
    play(when) {
      const voice = engine.playBuffer(buffers.get(note.midi)!, when, {
        gain: 0.18 * note.velocity ** 0.93 * lerp(1.08, 0.85, smoothstep(48, 94, note.midi)),
        pan: (panForPitch.get(note.midi) ?? 0) * 0.29,
        cutoff: 1800 + note.velocity * 7600,
      });
      const hold = Math.min(note.release - note.time, 1.20);
      voice.release(when + hold, lerp(0.073, 0.145, note.velocity));
    },
  }));
}
