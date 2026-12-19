import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../src/core/timeline/types';
import { buildScore } from '../src/works/0014-rose-relay/score';
import {
  bend, HALF_WIDTH, HEIGHTS, makeRanks, PITCH, POLE, PRONG_X, rackLayout, rate, WIDTH,
} from '../src/works/0014-rose-relay/forks';

const { notes, time, end } = buildScore();
const ranks = makeRanks(notes);
describe('Rose Relay', () => {
  it('keeps four complete parts and their different last phrase', () => {
    expect(notes).toEqual(buildScore().notes);
    expect(ranks.map(r => r.length)).toEqual([9,8,6,11]);
    expect(ranks.map((_,i) => notes.filter(n => n.voice === i).length)).toEqual([45,53,47,45]);
    expect(notes.every((n,i) => n.time >= (notes[i-1]?.time ?? 0) && n.release > n.time)).toBe(true);
    const at = (i: number) => notes.filter(n => n.eighth === i).map(n => n.midi);
    expect(at(0)).toEqual([72,69,60,53]);
    expect(at(4)).toEqual(at(44));
    expect(at(100)).toEqual([72,67,55,52]);
    expect(at(132)).toEqual([65,60,57,41]);
    expect(Math.min(...notes.map(n => n.midi))).toBe(41);
    expect(Math.max(...notes.map(n => n.midi))).toBe(74);
    expect(notes.every(n => n.time+n.duration <= end+1e-10)).toBe(true);
    expect(end).toBeCloseTo(64.431,3);
  });

  it('closes the correct circuit for every attack and releases every voice in both rests', () => {
    for (const n of notes) {
      const rank = ranks[n.voice];
      const fork = rank.find(f => f.midi === n.midi)!;
      expect(rank.filter(f => f.at(n.time).on)).toEqual([fork]);
      expect(fork.at(n.time-0.001).on).toBe(false);
      expect(fork.at(n.time).tip).toBe(0);
      expect(fork.at(n.time+0.06).lamp).toBe(1);
      expect(fork.at(n.release).on).toBe(false);
      const position = fork.at(n.time+.053);
      fork.at(end);
      expect(fork.at(n.time+.053)).toEqual(position);
    }
    for (const t of [-1,time(81),time(97),end+2]) {
      for (const f of ranks.flat()) expect(f.at(t)).toEqual({ tip: 0, lamp: 0, on: false });
    }
  });

  it('keeps tuning, a clamped root and positive clearances at maximum excursion', () => {
    const product = midiToFrequency(41) * 1.71 ** 2;
    expect(bend(0)).toBe(0);
    expect(bend(1)).toBe(1);
    expect(bend(.0001)).toBeLessThan(2e-8);
    ranks.forEach((r,v) => {
      for (const f of r) {
        expect(f.length**2 * midiToFrequency(f.midi)).toBeCloseTo(product,9);
        expect(rate(f.midi)*75).toBeCloseTo(midiToFrequency(f.midi),9);
        expect(.57 + f.length).toBeLessThan(HEIGHTS[v]-.14);
        const stroke = .023 * f.length;
        expect(PRONG_X - HALF_WIDTH - stroke).toBeGreaterThan(POLE);
        expect(PRONG_X + HALF_WIDTH + stroke).toBeLessThan(.215-.007);
        expect(PRONG_X + HALF_WIDTH + stroke).toBeLessThan(PITCH/2);
      }
    });
    for (const wide of [false,true]) {
      const {banks,width,height} = rackLayout(wide);
      banks.forEach(({x,y},i) => {
        expect(Math.abs(x)+WIDTH/2).toBeLessThanOrEqual(width/2+1e-9);
        expect(y+HEIGHTS[i]).toBeLessThanOrEqual(height/2+1e-9);
        for (const b of banks.slice(i+1)) {
          if (x === b.x) expect(y).toBeGreaterThan(b.y+HEIGHTS[banks.indexOf(b)]);
          else expect(Math.abs(x-b.x)).toBeGreaterThan(WIDTH);
        }
      });
    }
  });
});
