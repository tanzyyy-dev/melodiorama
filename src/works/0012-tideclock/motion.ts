import { smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, type NoteEvent } from '../../core/timeline/types';

export const bead = 0.106;
export const orbit = 2.95;

// 旋律を半径で描く。最後の区間だけ水路を絞り、口先の接線に入れる。
export function pearl(n: NoteEvent, t: number) {
  const remaining = n.time - t;
  const radius = orbit + (n.midi - (n.voice ? 54 : 72)) * 0.053 * smoothstep(0, 0.44, remaining);
  const angle = remaining * 0.84;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) + bead };
}

export function performer(part: NoteEvent[]) {
  const times = part.map((n) => n.time);
  return (t: number) => {
    const i = lastIndexAtOrBefore(times, t);
    const age = t - (times[i] ?? -Infinity);
    const wait = (times[i + 1] ?? Infinity) - t;
    const rest = smoothstep(0, 0.25, age) * smoothstep(0, 0.38, wait);
    const pulse = (part[i]?.velocity ?? 0) * Math.exp(-age * 7);
    const recoil = 0.1 * pulse * Math.sin(Math.min(Math.PI, age * 23)) * smoothstep(0, 0.06, wait);
    return { retreat: rest * 0.38 + recoil, pulse, age };
  };
}

// 第7小節で低声に、第15小節で上声に主題を渡す。定位にも同じ角度を使う。
export function exchange(t: number, bar: (n: number) => number) {
  return Math.PI * (smoothstep(bar(3), bar(7), t) + smoothstep(bar(11), bar(15), t));
}
