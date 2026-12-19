import { createTempoMap } from '../../core/timeline/tempo';
import { noteNameToMidi, type NoteEvent } from '../../core/timeline/types';
import { parts } from './parts';

export interface Step extends NoteEvent {
  length: number;
  shoe: number;
}

// 同時に発音する和音を低音から順に割り当てる。音価の途中では持ち替えない。
// 空いている足のうち、音域が近く、連打にならない組み合わせを探す。
function cast(cluster: Step[], until: number[]) {
  const hand = cluster[0].voice;
  const choices: number[] = [];
  let best: number[] = [];
  let cost = Infinity;
  function tryNext(first: number, weight: number) {
    if (choices.length === cluster.length) {
      if (weight < cost) {
        cost = weight;
        best = choices.slice();
      }
      return;
    }
    const n = cluster[choices.length];
    for (let j = first; j < 4; j++) {
      const i = 4 * hand + j;
      const rest = n.time - until[i];
      if (rest < -0.0001) continue;
      choices.push(i);
      const pitch = hand ? (n.midi - 34) / 10 : (n.midi - 61) / 10;
      tryNext(j + 1, weight + (pitch - j) ** 2 + 3 * Math.exp(-rest * 5));
      choices.pop();
    }
  }
  tryNext(0, 0);
  if (!best.length) throw new Error('Not enough tap shoes');
  cluster.forEach((n, i) => {
    n.shoe = best[i];
    until[n.shoe] = n.time + n.duration;
  });
}

function dynamics(bar: number, step: number) {
  if (bar < 5) return bar === 4 && step > 4 ? 0.64 : 0.89;
  if (bar <= 36 || (bar >= 69 && bar <= 84)) {
    const a = (bar - 5) % 16;
    if (a >= 12) return 0.87;
    return [0.57, 0.58 + Math.max(0, step - 3) * 0.07, 0.92, 0.9 - Math.max(0, step - 3) * 0.078][a % 4];
  }
  if (bar < 69) {
    const b = (bar - 37) % 16;
    return b < 8 ? 0.88 : b < 13 ? 0.61 : 0.63 + 0.08 * (b - 12);
  }
  if (bar === 98 || bar === 114) return step === 4 ? 1 : 0.88;
  return bar >= 149 ? 0.93 : 0.84;
}

export function buildScore() {
  const pulse = createTempoMap(parts.length * 8, (i) => {
    const bar = 1 + Math.floor(i / 8);
    const bpm = bar <= 4 ? 76 : bar <= 36 ? 81 : bar <= 68 ? 83 : bar <= 84 ? 80 : bar <= 116 ? 78 : 82;
    const ease = [36, 68, 84, 116, 120, 152].includes(bar) ? 1 + (i % 8) * 0.022 : 1;
    return (15 * ease) / bpm;
  });
  const notes: Step[] = [];
  const until = Array(8).fill(-1) as number[];
  parts.forEach((pair, b) => {
    const bar = b + 1;
    pair.forEach((line, voice) => {
      const groups = line.split(' ');
      if (groups.length !== 8) throw new Error('Incomplete bar');
      groups.forEach((chord, step) => {
        if (chord === '-') return;
        const i = b * 8 + step;
        const time = pulse.timeAt(i);
        // 「Repeat 8va」。二度目のB、次のAへの弱起で元の音域へ。
        const up = voice === 0 && bar >= 53 && bar <= 67;
        const cluster = chord.split('+').map((token) => {
          const [key, len] = token.split(':');
          const midi = noteNameToMidi(key) + (up ? 12 : 0);
          const length = Number(len ?? 1);
          const duration = pulse.timeAt(i + length) - time;
          const release = time + duration * (voice === 1 && length === 2 ? 0.7 : 0.93);
          const accent = voice ? (step % 4 === 0 ? 0.91 : 0.74) : step % 2 === 1 && length >= 2 ? 1 : 0.92;
          return {
            id: 0,
            time,
            midi,
            duration,
            release,
            velocity: dynamics(bar, step) * accent,
            voice,
            bar,
            step,
            length,
            shoe: -1,
          };
        });
        cast(cluster, until);
        notes.push(...cluster);
      });
    });
  });
  notes.sort((a, b) => a.time - b.time);
  return { notes: notes.map((n, id) => ({ ...n, id })), time: pulse.timeAt, end: pulse.timeAt(parts.length * 8) };
}
