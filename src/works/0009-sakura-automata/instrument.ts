import type { AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { lerp, mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency } from '../../core/timeline/types';
import { BEND_LEAD, kotoOpenPitch } from './motion';
import type { BowNote } from './score';

const RATE = 32000;
const CYCLE = 2048;

function bowedWave(midi: number) {
  const f = midiToFrequency(midi);
  const harmonics = Math.min(23, Math.floor(RATE * 0.41 / f));
  const modal = Array.from({ length: harmonics }, (_, i) => {
    const n = i + 1;
    const hz = f * n;
    const belly = 0.71 + 0.36 * Math.exp(-((hz - 650) ** 2) / 180000) +
      0.42 * Math.exp(-((hz - 1820) ** 2) / 470000);
    return belly * Math.abs(Math.cos(n * 0.27)) / n ** 0.91;
  });
  return Float32Array.from({ length: CYCLE + 1 }, (_, i) => {
    const phase = i * 2 * Math.PI / CYCLE;
    return modal.reduce((sum, amp, n) => sum + amp * Math.sin((n + 1) * phase - 0.08 * n * n), 0) * 0.54;
  });
}

function bowTone(note: BowNote, table: Float32Array, tied: boolean) {
  const hold = tied ? note.duration : note.release - note.time;
  const tail = tied ? 0.065 : 0.35;
  const out = new Float32Array(Math.ceil((hold + tail) * RATE));
  const f = midiToFrequency(note.midi);
  const seed = mulberry32(note.id * 7177 + 83);
  let phase = 0;
  let noise = 0;
  for (let i = 0; i < out.length; i++) {
    const time = i / RATE;
    const vibrato = Math.min(0.008, hold * 0.006) * smoothstep(0.18, 0.63, time) * Math.sin(2 * Math.PI * 4.9 * time);
    phase = (phase + f * (1 + vibrato) * CYCLE / RATE) % CYCLE;
    const index = Math.floor(phase);
    const wave = lerp(table[index], table[index + 1], phase - index);
    const scrape = (seed() * 2 - 1 - noise) * 0.13;
    noise = lerp(noise, noise + scrape, 0.26);
    const attack = smoothstep(0, note.slur ? 0.019 : 0.059, time);
    const body = (0.94 - 0.11 * smoothstep(0.09, hold, time)) * (1 + 0.034 * Math.sin(time * 17));
    const release = Math.exp(-Math.max(0, time - hold) / (tied ? 0.017 : 0.065));
    out[i] = (wave * body + scrape * (0.42 + 1.4 * Math.exp(-time / 0.028))) * attack * release *
      (1 - smoothstep(hold + tail * 0.71, hold + tail, time));
  }
  return out;
}

function kotoTone(midi: number) {
  const f = midiToFrequency(midi);
  const partialCount = Math.floor(Math.min(12, RATE * 0.45 / f));
  return Float32Array.from({ length: RATE * 3 }, (_, i) => {
    const t = i / RATE;
    let sum = 0;
    for (let j = 1; j <= partialCount; j++) {
      const ratio = j * Math.sqrt(1 + 0.00022 * (j * j - 1));
      const touch = Math.sin(Math.PI * j * 0.22);
      const decay = (0.68 + (80 - midi) * 0.003) / (0.65 + 0.39 * j);
      sum += (touch / j ** 1.18) * Math.sin(2 * Math.PI * f * ratio * t) * Math.exp(-t / decay);
    }
    return 0.98 * sum * smoothstep(0, 0.007, t) * (1 - smoothstep(2.66, 3, t));
  });
}

export function renderSampleBank(notes: readonly BowNote[]) {
  const melody = notes.filter((note) => note.voice === 0);
  const pitches = [...new Set(melody.map((note) => note.midi))];
  const tables = new Map(pitches.map((midi) => [midi, bowedWave(midi)]));
  const bows = new Map(melody.map((note, i) => [note.id, bowTone(note, tables.get(note.midi)!, melody[i + 1]?.slur ?? false)]));
  const koto = new Map([...new Set(notes.filter((note) => note.voice === 1).map((note) => note.midi))]
    .map((midi) => [midi, kotoTone(midi)]));
  return { bows, koto };
}

export function createCues(engine: AudioEngine, bank: ReturnType<typeof renderSampleBank>, notes: readonly BowNote[]): AudioCue[] {
  const prepare = (sources: typeof bank.bows) => new Map([...sources].map(([key, samples]) => {
    const buffer = engine.ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    return [key, buffer] as const;
  }));

  const bows = prepare(bank.bows);
  const koto = prepare(bank.koto);
  const damp = new Map<number, { time: number; falloff: number }>();
  const nextKoto = new Map<number, BowNote>();
  for (const note of [...notes].reverse()) {
    if (note.voice === 0) continue;
    const string = kotoOpenPitch(note.midi);
    const next = nextKoto.get(string);
    const bendChange = next && next.midi !== note.midi;
    const dampAt = bendChange ? next.time - BEND_LEAD - 0.035 : (next?.time ?? Infinity);
    const essentialTail = note.release + 0.20;
    const falloff = bendChange ? 0.035 : dampAt <= essentialTail ? 0.052 : 0.13;
    damp.set(note.id, { time: Math.min(essentialTail, dampAt), falloff });
    nextKoto.set(string, note);
  }

  return notes.map((note) => ({
    time: note.time,
    play(when) {
      const bowed = note.voice === 0;
      const voice = engine.playBuffer((bowed ? bows.get(note.id) : koto.get(note.midi))!, when, {
        pan: bowed ? -0.20 : 0.27,
        gain: note.velocity * (bowed ? 0.32 : 0.40),
        cutoff: bowed ? 2500 + 3600 * note.velocity : 5100 + 1800 * note.velocity,
      });
      if (!bowed) {
        const stop = damp.get(note.id)!;
        voice.release(when + stop.time - note.time, stop.falloff);
      }
    },
  }));
}
