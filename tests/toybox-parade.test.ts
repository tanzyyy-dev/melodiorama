import { describe, expect, it } from 'vitest';
import { midiToFrequency, noteNameToMidi } from '../src/core/timeline/types';
import { createCamera } from '../src/works/0010-toybox-parade/camera';
import { renderSampleBank } from '../src/works/0010-toybox-parade/instrument';
import {
  BARS, BOX_H, DECK_FRONT, DECK_THICK, DECK_Y, DRUM, GLOCK, LIFT_TRAVEL, METAL, PARTITION_Z, RACK_ABOVE,
  RACK_BELOW, PINION_Y, RISER_H, SOLDIER, barFrequency, malletHead,
} from '../src/works/0010-toybox-parade/layout';
import {
  ALPHA, E, MIN_TOP, REST, START_TIME, TAIL, armAt, buildMotion, impactSpeed,
} from '../src/works/0010-toybox-parade/motion';
import { BARS as BAR_COUNT, buildScore } from '../src/works/0010-toybox-parade/score';

const score = buildScore();
const motion = buildMotion(score);
const n = noteNameToMidi;

/** 小節の [8 分音符の位置, 音高, 8 分音符の長さ] */
function transcription(bar: number, voice: number) {
  const start = score.timeAtBar(bar);
  const eighth = (score.timeAtBar(bar + 1) - start) / 4;
  return score.notes.filter((note) => note.bar === bar && note.voice === voice).map((note) =>
    [Math.round((note.time - start) / eighth), note.midi, Math.round(note.duration / eighth)]);
}

describe('Toybox Parade — score', () => {
  it('keeps the four-bar introduction and the sixteen-bar song sung twice (1923 edition)', () => {
    expect(BAR_COUNT).toBe(36);
    expect(transcription(1, 0)).toEqual([[0, n('F4'), 2], [2, n('C4'), 1], [3, n('C4'), 1]]);
    expect(transcription(4, 1)).toEqual([[0, n('F3'), 2], [0, n('A3'), 2], [2, n('F2'), 2]]);
    // やっとこやっとこ繰り出した / おもちゃのマーチがラッタッタ
    const melody = (bar: number) => transcription(bar, 0).map(([, midi]) => midi);
    expect([5, 6, 7, 8].map(melody)).toEqual([
      [n('F4'), n('C4'), n('C4')], [n('F4'), n('C4'), n('C4')],
      [n('F4'), n('G4'), n('A4'), n('G4')], [n('C5')],
    ]);
    expect([9, 10, 11, 12].map(melody)).toEqual([
      [n('C5'), n('D5'), n('C5'), n('Bb4')], [n('A4'), n('Bb4'), n('A4'), n('G4')],
      [n('F4'), n('F4')], [n('E4'), n('G4')],
    ]);
    // 後半の終わりの 3 音だけが違う (D4 E4 F4 の終止)
    expect(melody(19)).toEqual([n('D4'), n('C4'), n('E4')]);
    expect(melody(20)).toEqual([n('C4'), n('F4')]);
    for (let bar = 5; bar <= 20; bar++) {
      expect(transcription(bar + 16, 0)).toEqual(transcription(bar, 0));
      expect(transcription(bar + 16, 1)).toEqual(transcription(bar, 1));
    }
    expect(score.notes.filter((note) => note.voice === 0)).toHaveLength(106);
    expect(score.notes.filter((note) => note.voice === 1)).toHaveLength(108);
  });

  it('plays the march at ♩=120 with only a slight broadening in the last two bars', () => {
    expect(score.timeAtBar(2) - score.timeAtBar(1)).toBeCloseTo(1, 10);
    expect(score.timeAtBar(35) - score.timeAtBar(34)).toBeCloseTo(1, 10);
    expect(score.end - score.timeAtBar(36)).toBeGreaterThan(1.1);
    expect(score.end).toBeLessThan(37);
    for (let i = 1; i < score.notes.length; i++) expect(score.notes[i].time).toBeGreaterThanOrEqual(score.notes[i - 1].time);
    expect(buildScore().notes).toEqual(score.notes);
  });
});

describe('Toybox Parade — instruments and mechanism', () => {
  it('tunes every bar by its length (free-free bar, f ∝ 1/L²) with one bar per pitch', () => {
    expect(BARS.filter((b) => b.instrument === GLOCK)).toHaveLength(9);
    expect(BARS.filter((b) => b.instrument === METAL)).toHaveLength(10);
    for (const bar of BARS) {
      const f = barFrequency(bar.length, bar.instrument.thickness, bar.instrument.material);
      expect(f).toBeCloseTo(midiToFrequency(bar.midi), 6);
    }
    for (const inst of [GLOCK, METAL]) {
      const bars = BARS.filter((b) => b.instrument === inst);
      for (let i = 1; i < bars.length; i++) {
        expect(bars[i].length).toBeLessThan(bars[i - 1].length);
        const ratio = (bars[i - 1].length / bars[i].length) ** 2;
        expect(ratio).toBeCloseTo(bars[i].frequency / bars[i - 1].frequency, 10);
      }
    }
  });

  it('brings each mallet down onto the centre of its bar exactly at the written onset', () => {
    expect(motion.strikes).toHaveLength(score.notes.length);
    for (const strike of motion.strikes) {
      const lane = motion.lanes[strike.bar.lane];
      expect(strike.bar.midi).toBe(strike.note.midi);
      const at = armAt(lane, strike.time);
      expect(at.phi).toBeCloseTo(0, 10);
      const head = malletHead(strike.bar, at.phi);
      expect(head.z).toBeCloseTo(strike.bar.instrument.z, 10);
      expect(head.y - strike.bar.instrument.headRadius).toBeCloseTo(
        strike.bar.instrument.top + strike.bar.instrument.thickness / 2, 10);
      // 直前までは板の上にある
      expect(armAt(lane, strike.time - 0.004).phi).toBeGreaterThan(0);
      expect(strike.liftStart).toBeGreaterThan(-0.6);
    }
  });

  it('falls freely after the pin lets go and never gains energy on the rebound', () => {
    for (const lane of motion.lanes) {
      let previous = -Infinity;
      for (const s of lane.strikes) {
        expect(s.liftStart).toBeGreaterThanOrEqual(previous - 1e-9);
        expect(s.top).toBeGreaterThanOrEqual(MIN_TOP);
        // 落下中は角速度が単調に増え、下向きにしか動かない
        let last = s.top;
        for (let t = s.release; t < s.time; t += 0.004) {
          const phi = armAt(lane, t).phi;
          expect(phi).toBeLessThanOrEqual(last + 1e-12);
          last = phi;
        }
        // 跳ね返りの高さは振り上げより低い (反発係数 E < 1)
        const w = E * impactSpeed(s.top);
        const peak = w * w / (2 * ALPHA);
        expect(peak).toBeLessThan(s.top);
        expect(peak).toBeGreaterThan(REST);
        for (let t = s.time; t < s.settle; t += 0.003) {
          expect(armAt(lane, t).phi).toBeLessThanOrEqual(peak + 1e-9);
          expect(armAt(lane, t).phi).toBeGreaterThanOrEqual(-1e-9);
        }
        expect(armAt(lane, s.settle).phi).toBe(REST);
        previous = s.settle;
      }
    }
  });

  it('cuts one pin per note on a drum that turns less than once, never doubling up a lane', () => {
    expect(motion.pins).toHaveLength(score.notes.length);
    const total = motion.drumAngle(score.end + TAIL);
    expect(total).toBeLessThan(2 * Math.PI);
    for (let lane = 0; lane < BARS.length; lane++) {
      const pins = motion.pins.filter((p) => p.lane === lane).sort((a, b) => a.from - b.from);
      for (const [i, pin] of pins.entries()) {
        expect(pin.to).toBeGreaterThan(pin.from);
        expect(pin.height).toBeGreaterThan(0);
        expect(pin.height).toBeLessThanOrEqual(DRUM.pinHeight + 1e-12);
        if (i > 0) expect(pin.from).toBeGreaterThanOrEqual(pins[i - 1].to);
      }
    }
    let last = -Infinity;
    for (let t = START_TIME; t < score.end + TAIL; t += 0.02) {
      const a = motion.drumAngle(t);
      expect(a).toBeGreaterThanOrEqual(last);
      last = a;
    }
    expect(motion.drumAngle(-1.5)).toBe(0);
  });

  it('lifts the band only with the rack while the lid is open, and stows it under the closed lid', () => {
    const end = score.end;
    for (let t = START_TIME; t < end + TAIL; t += 0.01) {
      const deck = motion.deck(t);
      expect(deck).toBeLessThanOrEqual(1e-12);
      expect(deck).toBeGreaterThanOrEqual(-LIFT_TRAVEL - 1e-12);
      // 床が箱の縁より上に出ているあいだ、ふたは開いている
      if (deck > -LIFT_TRAVEL + 0.01) expect(motion.lid(t)).toBeGreaterThan(1.5);
      // 歯竿は小歯車にかかり続ける
      const top = DECK_Y + deck;
      expect(top - RACK_BELOW).toBeLessThan(PINION_Y);
      expect(top + RACK_ABOVE).toBeGreaterThan(PINION_Y);
    }
    for (const t of [START_TIME, end + TAIL]) {
      expect(motion.lid(t)).toBeCloseTo(0, 10);
      const top = DECK_Y + motion.deck(t);
      expect(top - DECK_THICK).toBeGreaterThan(0.015);
      expect(top + RACK_ABOVE + 0.008).toBeLessThan(BOX_H);
      expect(top + RISER_H + SOLDIER.height * METAL.scale + 0.03).toBeLessThan(BOX_H);
    }
    for (const t of [0, score.timeAtBar(20), end]) expect(motion.deck(t)).toBeCloseTo(0, 12);
    expect(DECK_FRONT).toBeLessThan(PARTITION_Z - 0.02);
    const key = (t: number) => motion.key(t);
    expect(key(-4.6)).toBeGreaterThan(key(0));
    expect(key(score.timeAtBar(30))).toBeLessThan(key(score.timeAtBar(10)));
  });

  it('renders finite bar tones that start from silence', () => {
    const bank = renderSampleBank(score.notes.slice(0, 6));
    for (const wave of bank.values()) {
      expect(Math.abs(wave[0])).toBe(0);
      expect(Math.abs(wave.at(-1)!)).toBeLessThan(1e-6);
      expect(wave.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps a fixed composition when motion is reduced', () => {
    const camera = createCamera(score);
    camera.update(START_TIME, 390 / 844, true);
    const p = camera.cam.position.clone();
    camera.update(score.timeAtBar(25), 390 / 844, true);
    expect(camera.cam.position.equals(p)).toBe(true);
  });
});
