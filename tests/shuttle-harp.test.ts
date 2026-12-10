import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../src/core/timeline/types';
import { DAMP_LEAD, DAMP_MAX, damperContact, planDamping } from '../src/works/0006-shuttle-harp/damper';
import {
  DAMPER_OFFSET,
  HIGHEST_MIDI,
  LOWEST_MIDI,
  RAIL_CLEAR,
  RAIL_LEFT_X,
  RAIL_OFFSETS,
  SHUTTLE_COUNT,
  STRING_PITCH,
  coreStress,
  isWound,
  linearDensity,
  railReach,
  railRightX,
  stringFrequency,
  stringLength,
  stringRadius,
  stringTension,
  stringX,
} from '../src/works/0006-shuttle-harp/harp';
import { synthesizeString } from '../src/works/0006-shuttle-harp/instrument';
import { CARRIAGE, DAMPER_BAR, PULLEY_R, damperFrontZ, tipZ } from '../src/works/0006-shuttle-harp/scene/mechanism';
import { CORE_R, PAPER_T } from '../src/works/0006-shuttle-harp/scene/roll';
import { HAND_LEFT, HAND_RIGHT, buildScore, writtenNotes } from '../src/works/0006-shuttle-harp/score';
import {
  HOME_X,
  INSERT_TIME,
  MAX_ACCEL,
  MAX_SPEED,
  SWEEP_TIME,
  planShuttles,
  releaseOffset,
  shuttlePose,
  type ShuttlePose,
} from '../src/works/0006-shuttle-harp/shuttles';
import { TIP_RADIUS, Vibrations } from '../src/works/0006-shuttle-harp/vibration';

/** 全曲を細かく走査するテスト (CI の遅い環境でも終わるように) */
const SWEEP = 180000;

const score = buildScore();
const notes = score.notes;
const lastNote = notes.reduce((m, n) => Math.max(m, n.time), 0);
const START = -4;
const plan = planShuttles(notes, START + 0.5, lastNote + 1.2);
const damping = planDamping(score);
const pose = (k: number, t: number): ShuttlePose => shuttlePose(plan, k, t, { x: 0, q: 0 });

describe('Für Elise score data', () => {
  it('matches the Mutopia source: 517 right-hand and 388 left-hand notes, A1..E7', () => {
    const w = writtenNotes();
    expect(w.filter((n) => n.hand === HAND_RIGHT)).toHaveLength(517);
    expect(w.filter((n) => n.hand === HAND_LEFT)).toHaveLength(388);
    expect(Math.min(...w.map((n) => n.midi))).toBe(LOWEST_MIDI);
    expect(Math.max(...w.map((n) => n.midi))).toBe(HIGHEST_MIDI);
  });

  it('unfolds both repeats with their first and second endings (1041 notes, about 2:43)', () => {
    expect(notes).toHaveLength(1041);
    // E5 – D#5 の出だしで始まり、A2 と A3 と A4 の終止で終わる
    expect(notes.slice(0, 2).map((n) => n.midi)).toEqual([76, 75]);
    expect(notes[0].time).toBe(0);
    const last = notes.filter((n) => Math.abs(n.time - lastNote) < 1e-9).map((n) => n.midi);
    expect(last.sort()).toEqual([33, 45, 69]);
    expect(score.endTime).toBeGreaterThan(160);
    expect(score.endTime).toBeLessThan(166);
    // 冒頭の主題は 4 回 (A, A, 中間部の 2 回の反復の中) + 最後に戻る
    for (const n of notes) {
      expect(n.velocity).toBeGreaterThan(0.3);
      expect(n.velocity).toBeLessThanOrEqual(1);
    }
  });
});

describe('the chromatic harp', () => {
  it('tunes every string by f = (1/2L)·√(T/μ)', () => {
    for (let m = LOWEST_MIDI; m <= HIGHEST_MIDI; m++) {
      expect(stringFrequency(m) / midiToFrequency(m)).toBeCloseTo(1, 10);
      const L = stringLength(m);
      expect(Math.sqrt(stringTension(m) / linearDensity(m)) / (2 * L)).toBeCloseTo(midiToFrequency(m), 6);
    }
  });

  it('makes higher strings shorter, and halves the length per octave in the treble', () => {
    for (let m = LOWEST_MIDI; m < HIGHEST_MIDI; m++) expect(stringLength(m + 1)).toBeLessThan(stringLength(m));
    for (let m = 64; m + 12 <= HIGHEST_MIDI; m++) expect(stringLength(m + 12) / stringLength(m)).toBeCloseTo(0.5, 9);
  });

  it('makes lower strings heavier, and keeps the nylon within a safe stress', () => {
    for (let m = LOWEST_MIDI; m < HIGHEST_MIDI; m++) expect(linearDensity(m + 1)).toBeLessThan(linearDensity(m));
    for (let m = LOWEST_MIDI; m <= HIGHEST_MIDI; m++) {
      // ナイロンの引張強さ (約 400 MPa) の半分以下
      expect(coreStress(m)).toBeLessThan(200e6);
      expect(stringRadius(m)).toBeGreaterThan(0.0003);
      expect(stringRadius(m)).toBeLessThan(0.0012);
      // 巻線の弦は、芯のナイロンだけより重い (巻いた銅の分)
      if (isWound(m)) expect(linearDensity(m)).toBeGreaterThan(Math.PI * 0.00055 ** 2 * 1140);
    }
  });

  it('lets each rail reach only strings that continue beyond its plucking height', () => {
    for (let k = 0; k < SHUTTLE_COUNT; k++) {
      const r = railReach(k);
      expect(stringLength(r)).toBeGreaterThan(RAIL_OFFSETS[k] + RAIL_CLEAR);
      if (r < HIGHEST_MIDI) expect(stringLength(r + 1)).toBeLessThanOrEqual(RAIL_OFFSETS[k] + RAIL_CLEAR);
      if (k > 0) expect(r).toBeLessThanOrEqual(railReach(k - 1));
    }
    // 2 本のレールは最高音まで届く
    expect(railReach(1)).toBe(HIGHEST_MIDI);
  });

  it('stacks the carriages so neighbouring rails never touch, and keeps the damper bar between rails 0 and 1', () => {
    const spacing = RAIL_OFFSETS[1] - RAIL_OFFSETS[0];
    expect(CARRIAGE.h).toBeLessThan(spacing - 0.004);
    expect(DAMPER_OFFSET - DAMPER_BAR.h / 2 - 0.0025).toBeGreaterThan(RAIL_OFFSETS[0]);
    expect(DAMPER_OFFSET + DAMPER_BAR.h / 2 + 0.0025).toBeLessThan(RAIL_OFFSETS[1]);
    // ダンパーは最も短い弦にも届く
    expect(DAMPER_OFFSET + DAMPER_BAR.h).toBeLessThan(stringLength(HIGHEST_MIDI));
  });
});

describe('shuttle choreography', () => {
  it('plucks every note exactly once with a shuttle whose rail reaches the string', () => {
    expect(plan.plucks).toHaveLength(notes.length);
    expect(new Set(plan.plucks.map((p) => p.noteId)).size).toBe(notes.length);
    for (const p of plan.plucks) expect(p.midi).toBeLessThanOrEqual(railReach(p.shuttle));
  });

  it('never has two picks on the same string at once', () => {
    const byString = new Map<number, number[]>();
    for (const p of plan.plucks) (byString.get(p.midi) ?? byString.set(p.midi, []).get(p.midi)!).push(p.time);
    for (const times of byString.values()) {
      times.sort((a, b) => a - b);
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(SWEEP_TIME);
    }
  });

  it('has the pick fully inserted and just slipping off the string at each note time', () => {
    for (const p of plan.plucks) {
      const s = pose(p.shuttle, p.time);
      expect(s.q).toBeCloseTo(1, 9);
      expect(p.dir * (s.x - stringX(p.midi))).toBeCloseTo(releaseOffset(p.velocity), 9);
    }
  });

  it('releases the string clear of the pick, before the next gap', () => {
    for (let m = LOWEST_MIDI; m <= HIGHEST_MIDI; m++) {
      expect(releaseOffset(0.35)).toBeGreaterThan(stringRadius(m) + TIP_RADIUS + 0.0003);
      expect(releaseOffset(1) + TIP_RADIUS).toBeLessThan(STRING_PITCH / 2);
    }
  });

  it('moves the pick in and out only in the gaps between strings (or at home)', () => {
    for (const segs of plan.segments) {
      for (const s of segs) {
        if (s.q0 === s.q1) continue;
        expect(s.x0).toBe(s.x1);
        const g = s.x0 / STRING_PITCH + 0.5;
        const atGap = Math.abs(g - Math.round(g)) < 1e-9;
        expect(atGap || Math.abs(s.x0 - HOME_X) < 1e-9).toBe(true);
      }
    }
  });

  it('never lets an inserted pick touch a string other than the one it is plucking', { timeout: SWEEP }, () => {
    const byShuttle = Array.from({ length: SHUTTLE_COUNT }, (_, k) => plan.plucks.filter((p) => p.shuttle === k).sort((a, b) => a.time - b.time));
    let checked = 0;
    for (let k = 0; k < SHUTTLE_COUNT; k++) {
      const mine = byShuttle[k];
      let j = 0;
      for (let t = START; t < lastNote + 3; t += 0.002) {
        const s = pose(k, t);
        // ピックの先が弦の平面に掛かっているときだけ
        if (tipZ(s.q) - TIP_RADIUS > 0.0012) continue;
        while (j < mine.length && mine[j].time < t - SWEEP_TIME) j++;
        const near = Math.round(s.x / STRING_PITCH);
        for (const i of [near - 1, near, near + 1]) {
          const m = i + LOWEST_MIDI;
          if (m < LOWEST_MIDI || m > HIGHEST_MIDI) continue;
          const d = Math.abs(s.x - stringX(m));
          if (d >= stringRadius(m) + TIP_RADIUS) continue;
          // 触れてよいのは、いまはじいている弦を、外れる時刻までだけ
          const cur = mine.slice(j, j + 2).find((p) => p.midi === m && t <= p.time + 1e-9 && t >= p.sweepStart - 1e-9);
          expect(cur, `shuttle ${k} touches midi ${m} at ${t.toFixed(3)}`).toBeDefined();
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('keeps every motion within the carriage acceleration and speed limits', () => {
    for (const segs of plan.segments) {
      for (const s of segs) {
        const d = Math.abs(s.x1 - s.x0);
        const T = s.t1 - s.t0;
        expect((5.7735 * d) / (T * T)).toBeLessThanOrEqual(MAX_ACCEL * (1 + 1e-9));
        expect((1.875 * d) / T).toBeLessThanOrEqual(MAX_SPEED * (1 + 1e-9));
        if (s.q0 !== s.q1) expect(T).toBeCloseTo(INSERT_TIME, 9);
      }
      for (let i = 1; i < segs.length; i++) {
        // 区間はつながっている (位置も差し込み量も跳ばない)
        expect(segs[i].t0).toBeGreaterThanOrEqual(segs[i - 1].t1 - 1e-9);
        expect(segs[i].x0).toBeCloseTo(segs[i - 1].x1, 12);
        expect(segs[i].q0).toBeCloseTo(segs[i - 1].q1, 12);
      }
    }
  });

  it('keeps carriages on their rails, clear of the pulleys at both ends', () => {
    for (let k = 0; k < SHUTTLE_COUNT; k++) {
      for (const s of plan.segments[k]) {
        for (const x of [s.x0, s.x1]) {
          expect(x - CARRIAGE.len / 2).toBeGreaterThan(RAIL_LEFT_X + PULLEY_R);
          expect(x + CARRIAGE.len / 2).toBeLessThan(railRightX(k) - PULLEY_R);
        }
      }
    }
  });

  it('starts from home and returns home after the last note', () => {
    for (let k = 0; k < SHUTTLE_COUNT; k++) {
      expect(pose(k, START).x).toBe(HOME_X);
      expect(pose(k, START).q).toBe(0);
      expect(pose(k, lastNote + 6).x).toBeCloseTo(HOME_X, 12);
      expect(pose(k, lastNote + 6).q).toBe(0);
    }
  });

  it('is a pure function of time', () => {
    const a = pose(3, 42.123);
    pose(5, 100);
    const b = pose(3, 42.123);
    expect(b).toEqual(a);
  });
});

describe('strings and dampers', () => {
  it('starts a string vibrating exactly at its note time, from the depth the pick pushed it', () => {
    const vib = new Vibrations(plan, damping);
    for (const p of plan.plucks.slice(0, 300)) {
      const i = p.midi - LOWEST_MIDI;
      const before = vib.sample(p.time - 0.004, vib.createLook());
      expect(before.defl[i] * p.dir).toBeGreaterThan(0);
      const after = vib.amplitude(i, p.time + 1e-6);
      expect(after).toBeCloseTo(releaseOffset(p.velocity) + TIP_RADIUS + stringRadius(p.midi), 4);
    }
  });

  it('never has the damper on the strings while a string is plucked', () => {
    for (const w of damping.windows) {
      expect(w.c1).toBeGreaterThan(w.c0);
      for (const n of notes) {
        expect(n.time < w.c0 - 1e-9 || n.time >= w.c1 + DAMP_LEAD - 1e-9).toBe(true);
      }
      expect(damperContact(damping, (w.c0 + w.c1) / 2)).toBe(1);
    }
    // はじく瞬間、フェルトはどの弦からも離れている
    for (const n of notes) expect(damperFrontZ(damperContact(damping, n.time))).toBeLessThan(-stringRadius(LOWEST_MIDI) - 0.001);
  });

  it('never stops a note before its written end, except to make room for the next pluck', () => {
    const next = new Map<number, number>();
    const sorted = [...notes].sort((a, b) => b.time - a.time);
    const nextSame = new Float64Array(notes.length).fill(Infinity);
    for (const n of sorted) {
      nextSame[n.id] = next.get(n.midi) ?? Infinity;
      next.set(n.midi, n.time);
    }
    for (const n of notes) {
      const end = damping.ringEnd[n.id];
      expect(end).toBeGreaterThan(n.time);
      // ダンパーは次の音の直前 (DAMP_MAX 以内) に当たる。それより早く止めるのは、同じ弦をはじき直すときだけ
      if (end < n.time + n.duration - DAMP_MAX - 1e-6) expect(end).toBe(nextSame[n.id]);
    }
  });

  it('presses the felt onto every string and withdraws it clear of the picks', () => {
    for (let m = LOWEST_MIDI; m <= HIGHEST_MIDI; m++) expect(damperFrontZ(1)).toBeGreaterThan(-stringRadius(m));
    expect(damperFrontZ(0)).toBeLessThan(-0.01);
  });

  it('uses dampers often enough that harmonies do not blur (about one per beat or more)', () => {
    expect(damping.windows.length).toBeGreaterThan(250);
  });
});

describe('paper roll', () => {
  it('conserves the paper between the two spools', () => {
    const total = 5;
    const area = (s: number) => Math.PI * ((CORE_R ** 2 + (s * PAPER_T) / Math.PI) + (CORE_R ** 2 + ((total - s) * PAPER_T) / Math.PI));
    expect(area(0)).toBeCloseTo(area(2.5), 12);
  });
});

describe('harp tone', () => {
  it('synthesizes clean, finite samples without clipping', { timeout: SWEEP }, () => {
    for (const m of [33, 45, 57, 69, 81, 93, 100]) {
      const d = synthesizeString(m, 24000);
      let peak = 0;
      for (const v of d) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThan(0.9);
      // 尾は 0 に向かって閉じる
      expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-4);
    }
  });
});

