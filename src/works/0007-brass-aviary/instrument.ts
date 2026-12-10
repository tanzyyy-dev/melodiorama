import type { AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import type { Pipe } from './organ';

const SAMPLE_RATE = 48000;
const AIR_RELEASE = 0.027;

interface Tone {
  readonly samples: Float32Array<ArrayBuffer>;
  readonly fundamental: number;
  readonly loopStart: number;
  readonly loopEnd: number;
}

function renderPipe(pipe: Pipe): Tone {
  const frequency = midiToFrequency(pipe.midi);
  // 整数サンプルで 16 周期を作り、再生速度の補正で正しい音高に合わせる。
  const period = Math.round(16 * SAMPLE_RATE / frequency);
  const fundamental = 16 * SAMPLE_RATE / period;
  const periodsBeforeLoop = Math.max(2, Math.ceil(0.14 * SAMPLE_RATE / period));
  const loopOffset = periodsBeforeLoop * period;
  const samples = new Float32Array(loopOffset + period + 2);
  const noise = mulberry32(pipe.midi * 104729);
  const partials = pipe.stopped ? [1, 0.14, 0.43, 0.055, 0.16, 0.035, 0.072, 0.014, 0.04]
    : [1, 0.38, 0.20, 0.12, 0.072, 0.038, 0.023, 0.014];
  let breath = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE;
    const phase = 2 * Math.PI * (i % period) * 16 / period;
    const air = smoothstep(0, 0.005, t) * (1 - smoothstep(0.008, 0.072, t));
    breath = 0.75 * breath + 0.25 * (noise() * 2 - 1);
    let signal = 0;
    for (let j = 0; j < partials.length; j++) {
      const harmonic = j + 1;
      if (harmonic * fundamental >= 9000) break;
      signal += partials[j] * Math.sin(phase * harmonic + j * 0.42) *
        smoothstep(0, (pipe.stopped ? 0.029 : 0.018) + j * 0.002, t);
    }
    const chiff = Math.sin(phase * (pipe.stopped ? 3 : 2)) * air * 0.12;
    samples[i] = (signal * 0.79 + chiff + breath * air * 0.18) * (1 - 0.11 * smoothstep(0.028, 0.13, t));
  }
  return { samples, fundamental, loopStart: loopOffset / SAMPLE_RATE, loopEnd: (loopOffset + period) / SAMPLE_RATE };
}

export function renderSampleBank(pipes: readonly Pipe[]) {
  return new Map(pipes.map((pipe) => [pipe.midi, { tone: renderPipe(pipe), pan: pipe.x * 0.23 }]));
}

export function createCues(engine: AudioEngine, bank: ReturnType<typeof renderSampleBank>, notes: readonly NoteEvent[]): AudioCue[] {
  const playable = new Map([...bank].map(([midi, { tone, pan }]) => {
    const buffer = engine.ctx.createBuffer(1, tone.samples.length, SAMPLE_RATE);
    buffer.copyToChannel(tone.samples, 0);
    return [midi, { tone, buffer, pan }];
  }));

  return notes.map((note) => ({
    time: note.time,
    play(when) {
      const { tone, buffer, pan } = playable.get(note.midi)!;
      const hold = note.release - note.time;
      const weight = note.midi < 60 ? 1.12 : 0.92;
      const voice = engine.playBuffer(buffer, when, {
        pan,
        gain: 0.155 * weight * note.velocity ** 1.18,
        cutoff: 2500 + note.velocity * 4700,
        playbackRate: midiToFrequency(note.midi) / tone.fundamental,
        loop: { start: tone.loopStart, end: tone.loopEnd, maxDuration: hold + 0.3 },
      });
      voice.release(when + hold, AIR_RELEASE);
    },
  }));
}
