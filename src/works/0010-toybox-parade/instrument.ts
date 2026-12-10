import type { AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { mulberry32, smoothstep } from '../../core/math';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import type { Strike } from './motion';

const RATE = 32000;

/**
 * 両端自由の棒の振動モード (1 : 2.756 : 5.404 : 8.933)。中央を打つと偶数番目 (2.756, 8.933) は
 * 節に当たるので弱く、わずかに中心を外れたぶんだけ鳴る。高いモードほど速く減衰する。
 */
const MODES = [1, 2.756, 5.404, 8.933];

function barTone(midi: number, kind: 'glock' | 'metal') {
  const f = midiToFrequency(midi);
  const glock = kind === 'glock';
  const amps = glock ? [1, 0.07, 0.34, 0.035] : [1, 0.16, 0.21, 0.03];
  const decay = glock ? 1.55 - (midi - 60) * 0.025 : 1.25 - (midi - 41) * 0.012;
  const seconds = glock ? 2.6 : 2.2;
  const noise = mulberry32(midi * 131 + (glock ? 7 : 3));
  const out = new Float32Array(Math.ceil(seconds * RATE));
  let click = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let sum = 0;
    for (let m = 0; m < MODES.length; m++) {
      const hz = f * MODES[m];
      if (hz > RATE * 0.45) continue;
      sum += amps[m] * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * (1 + m * m * 1.9) / decay);
    }
    // 低い音は小型スピーカーでも音程が聞こえるよう、2 倍音にあたる板の縁の鳴りを少し足す。
    if (!glock) sum += 0.12 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t / 0.5);
    // 玉が当たる音: 硬いほど短く明るい
    click = click * (glock ? 0.55 : 0.72) + (noise() * 2 - 1) * (1 - (glock ? 0.55 : 0.72));
    sum += click * (glock ? 0.32 : 0.28) * Math.exp(-t / (glock ? 0.004 : 0.007));
    out[i] = sum * smoothstep(0, 0.0015, t) * (1 - smoothstep(seconds - 0.4, seconds, t));
  }
  return out;
}

export function renderSampleBank(notes: readonly NoteEvent[]) {
  const key = (n: NoteEvent) => `${n.voice}:${n.midi}`;
  const tones = new Map<string, Float32Array<ArrayBuffer>>();
  for (const note of notes) {
    if (!tones.has(key(note))) tones.set(key(note), barTone(note.midi, note.voice === 0 ? 'glock' : 'metal'));
  }
  return tones;
}

export function createCues(
  engine: AudioEngine, bank: ReturnType<typeof renderSampleBank>, notes: readonly NoteEvent[],
  strikes: readonly Strike[],
): AudioCue[] {
  const buffers = new Map([...bank].map(([k, samples]) => {
    const buffer = engine.ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    return [k, buffer] as const;
  }));
  const strength = new Map(strikes.map((s) => [s.note.id, s.strength]));
  // 同じ音板を打ち直す直前に前の響きを止める (玉が板に触れて振動が入れ替わる)。
  const next = new Map<number, number>();
  const restrike = new Map<string, number>();
  for (const note of [...notes].reverse()) {
    const k = `${note.voice}:${note.midi}`;
    next.set(note.id, restrike.get(k) ?? Infinity);
    restrike.set(k, note.time);
  }
  return notes.map((note) => ({
    time: note.time,
    play(when) {
      const glock = note.voice === 0;
      const v = note.velocity * (strength.get(note.id) ?? 1) ** 1.4;
      const pan = (glock ? 0.5 : 0.35) * ((note.midi - (glock ? 67 : 53)) / 14);
      const voice = engine.playBuffer(buffers.get(`${note.voice}:${note.midi}`)!, when, {
        pan, gain: v * (glock ? 0.145 : 0.17), cutoff: (glock ? 5200 : 2600) + 4200 * v,
      });
      const again = next.get(note.id)!;
      if (Number.isFinite(again)) voice.release(when + again - note.time - 0.004, 0.008);
    },
  }));
}
