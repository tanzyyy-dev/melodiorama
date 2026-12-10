import { describe, expect, it } from 'vitest';
import { noteNameToMidi } from '../src/core/timeline/types';
import {
  CANDLE_TIMES,
  MIN_REPLUCK,
  OMEGA,
  SPIN_FULL,
  SPIN_START,
  START_TIME,
  angularVelocity,
  buildChoreography,
  discAngle,
  pinWorldAngle,
} from '../src/works/0003-candle-pyramid/choreography';
import { synthesizeTooth, toothLevel } from '../src/works/0003-candle-pyramid/instrument';
import {
  COMB_LIFT,
  PIN_R,
  PIN_TOP,
  STOP_ANGLE,
  TOOTH_ROOT_Y,
  TOOTH_THICK,
  TOOTH_TIP_Y,
  TOOTH_WIDTH,
} from '../src/works/0003-candle-pyramid/layout';
import {
  BARS_PER_VERSE,
  VERSE_SECONDS,
  VOICE_SOPRANO,
  buildStilleNachtScore,
} from '../src/works/0003-candle-pyramid/score';

const score = buildStilleNachtScore();
const notes = score.timeline.notes;
const last = score.timeline.lastNoteTime;
const ch = buildChoreography(score.verse, notes);
const TAU = Math.PI * 2;
const wrap = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const midis = (s: string) => s.split(/\s+/).map(noteNameToMidi);

describe('Stille Nacht score (Gruber, 1818 version)', () => {
  it('has 3 verses of 13 bars in 6/8 with identical notes', () => {
    expect(score.verse).toHaveLength(277);
    expect(notes).toHaveLength(277 * 3);
    const key = (n: (typeof notes)[number]) => `${(n.bar - 1) % BARS_PER_VERSE}:${n.step}:${n.voice}:${n.midi}`;
    const v = [0, 1, 2].map((k) => notes.filter((n) => Math.floor((n.bar - 1) / BARS_PER_VERSE) === k).map(key));
    expect(v[1]).toEqual(v[0]);
    expect(v[2]).toEqual(v[0]);
  });

  it('keeps the original melody, including the D# of bar 3', () => {
    const sop = score.verse.filter((n) => n.voice === VOICE_SOPRANO).map((n) => n.midi);
    expect(sop.slice(0, 13)).toEqual(midis('A4 B4 A4 F#4 A4 B4 A4 F#4 E5 D#5 E5 C#5 D5'));
    expect(sop.slice(-9)).toEqual(midis('D5 F#5 D5 A4 F#4 A4 G4 E4 D4'));
  });

  it('is time-ordered and deterministic', () => {
    for (let i = 1; i < notes.length; i++) expect(notes[i].time).toBeGreaterThanOrEqual(notes[i - 1].time);
    expect(buildStilleNachtScore().timeline.notes).toEqual(notes);
  });
});

describe('Candle Pyramid physics and synchronisation', () => {
  it('tooth length follows the cantilever law (f · L² is constant)', () => {
    const k = ch.teeth.map((t) => t.frequency * t.length * t.length);
    for (const x of k) expect(x / k[0]).toBeCloseTo(1, 10);
    // 低い音ほど長い
    for (const a of ch.teeth) for (const b of ch.teeth) if (a.midi < b.midi) expect(a.length).toBeGreaterThan(b.length);
  });

  it('every note sounds when its pin passes the tip of its tooth', () => {
    for (const p of ch.plucks) {
      expect(p.pin.tooth).toBe(p.tooth);
      expect(Math.abs(wrap(pinWorldAngle(p.pin, p.note.time) - p.tooth.tipAngle))).toBeLessThan(1e-9);
      expect(p.pin.radius).toBeCloseTo(p.tooth.tipR, 12);
      // 櫛は下りている
      expect(ch.combLift(p.note.time)).toBe(0);
    }
  });

  it('the disc turns exactly once per verse while playing, at constant speed', () => {
    for (const t of [0, 10, 40.5, last]) expect(angularVelocity(t)).toBe(OMEGA);
    for (let v = 1; v < 3; v++) expect(discAngle(v * VERSE_SECONDS + 3) - discAngle(3)).toBeCloseTo(v * TAU, 9);
  });

  it('the candles are lit before the heat starts the wheel, which never turns backwards', () => {
    expect(SPIN_START).toBeGreaterThan(CANDLE_TIMES[0]);
    expect(angularVelocity(SPIN_START - 0.01)).toBe(0);
    let prev = discAngle(START_TIME);
    for (let t = START_TIME; t < last + 12; t += 0.05) {
      expect(angularVelocity(t)).toBeGreaterThanOrEqual(0);
      const a = discAngle(t);
      expect(a).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = a;
    }
    expect(SPIN_FULL).toBeLessThan(-0.5);
  });

  it('no tooth is plucked when no note is due: the comb is lifted for every other pin pass', () => {
    const end = last + 12;
    let checked = 0;
    for (const pin of ch.pins) {
      // θ(t) = tipAngle - pin.angle + 2πk の解をすべて求める
      for (let k = -2; k < 6; k++) {
        const target = pin.tooth.tipAngle - pin.angle + k * TAU;
        if (target < discAngle(START_TIME) || target > discAngle(end)) continue;
        let lo = START_TIME;
        let hi = end;
        for (let i = 0; i < 80; i++) {
          const mid = (lo + hi) / 2;
          if (discAngle(mid) < target) lo = mid;
          else hi = mid;
        }
        const t = (lo + hi) / 2;
        checked++;
        const isNote = ch.plucks.some((p) => p.pin === pin && Math.abs(p.note.time - t) < 1e-6);
        if (!isNote) expect(ch.combLift(t)).toBeCloseTo(COMB_LIFT, 9);
      }
    }
    expect(checked).toBeGreaterThan(ch.plucks.length);
  });

  it('the stop wheel is advanced by the stop pin, once per turn', () => {
    for (const ts of ch.stopSteps) expect(Math.abs(wrap(ch.stopPinAngle + discAngle(ts) - STOP_ANGLE))).toBeLessThan(1e-9);
    expect(ch.combLift(START_TIME)).toBe(COMB_LIFT);
    expect(ch.combLift(last + 2)).toBeCloseTo(COMB_LIFT, 9);
  });

  it('a tooth is never plucked again before its damper can act', () => {
    for (const list of ch.plucksByTooth) {
      for (let i = 1; i < list.length; i++) expect(list[i].note.time - list[i - 1].note.time).toBeGreaterThanOrEqual(MIN_REPLUCK - 1e-9);
    }
  });

  it('pins pass under the comb back and the other teeth without touching', () => {
    expect(TOOTH_ROOT_Y - 0.005).toBeGreaterThan(PIN_TOP);
    const radii = [...new Set(ch.teeth.map((t) => t.tipR))].sort((a, b) => a - b);
    for (let i = 1; i < radii.length; i++) expect(radii[i] - radii[i - 1]).toBeGreaterThan(PIN_R + TOOTH_WIDTH / 2);
    for (const tooth of ch.teeth) {
      for (const rho of radii) {
        if (Math.abs(rho - tooth.tipR) < 1e-9) continue;
        if (rho < tooth.r || rho > tooth.tipR) continue;
        const s = Math.sqrt(rho * rho - tooth.r * tooth.r);
        const y = TOOTH_ROOT_Y - ((TOOTH_ROOT_Y - TOOTH_TIP_Y) * s) / tooth.length - TOOTH_THICK / 2;
        expect(y).toBeGreaterThan(PIN_TOP);
      }
    }
  });

  it('a tooth vibrates only after it is plucked, and the damper stops it before the next pluck', () => {
    const list = ch.plucksByTooth.find((l) => l.length > 3)!;
    const [a, b] = list;
    expect(toothLevel(a, b, a.note.time - 0.01)).toBe(0);
    expect(toothLevel(a, b, a.note.time + 0.05)).toBeGreaterThan(0.5);
    expect(toothLevel(a, b, b.note.time)).toBeLessThan(0.05);
  });

  it('renders finite tooth tones with headroom', () => {
    for (const t of [ch.teeth[0], ch.teeth[ch.teeth.length - 1]]) {
      const a = synthesizeTooth(t.midi, t.frequency, 16000);
      let peak = 0;
      for (const x of a) {
        expect(Number.isFinite(x)).toBe(true);
        peak = Math.max(peak, Math.abs(x));
      }
      expect(peak).toBeLessThan(0.7);
    }
  });
});
