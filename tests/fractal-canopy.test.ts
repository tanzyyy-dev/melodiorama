import { describe, expect, it } from 'vitest';
import { midiToFrequency, noteNameToMidi } from '../src/core/timeline/types';
import { createCamera } from '../src/works/0011-fractal-canopy/camera';
import { renderSampleBank } from '../src/works/0011-fractal-canopy/instrument';
import {
  BAR_ANGLE, DEPTHS, PLATES, PLINTH, RATIO, SCALE, THICKNESS, TRACKS, TREE, along, barFrequency, branchRadius,
  cross, dot, hammerHead, length, plateOf, readerAngle, sub, type Plate, type Vec3,
} from '../src/works/0011-fractal-canopy/layout';
import {
  E, REST, START_TIME, TAIL, buildMotion, desiredTop, hammerAt, impactSpeed,
} from '../src/works/0011-fractal-canopy/motion';
import {
  BASS, CANON_LAG, ENTRY, FINAL, GROUND, PROGRAM_NOTES, STEPS_PER_BAR, buildScore,
} from '../src/works/0011-fractal-canopy/score';

const score = buildScore();
const motion = buildMotion(score);
const n = noteNameToMidi;
const voice = (v: number) => score.notes.filter((note) => note.voice === v);
const stepOf = (time: number) => Math.round(score.stepAt(time));

describe('Fractal Canopy — score (Pachelbel, Canon in D; Mutopia 2047)', () => {
  it('has the canon: the second and third violins are the first, two and four bars later', () => {
    expect(PROGRAM_NOTES).toHaveLength(593);
    expect(voice(0)).toHaveLength(593);
    expect(voice(1)).toHaveLength(577);
    expect(voice(2)).toHaveLength(561);
    const key = (v: number, lag: number) => voice(v).map((note) => `${stepOf(note.time) - lag}:${note.midi}`);
    expect(key(1, CANON_LAG)).toEqual(key(0, 0).slice(0, 577));
    expect(key(2, 2 * CANON_LAG)).toEqual(key(0, 0).slice(0, 561));
    // 入りは第 3・5・7 小節、旋律は F#5 E5 D5 C#5 | B4 A4 B4 C#5
    expect(voice(0)[0].bar).toBe(3);
    expect(voice(1)[0].bar).toBe(5);
    expect(voice(2)[0].bar).toBe(7);
    expect(voice(0).slice(0, 8).map((x) => x.midi)).toEqual(['F#5', 'E5', 'D5', 'C#5', 'B4', 'A4', 'B4', 'C#5'].map(n));
  });

  it('ends on the D major chord at the first beat of bar 57 (A4, F#5, D5 over D3)', () => {
    const last = score.notes.filter((note) => stepOf(note.time) === FINAL).map((note) => [note.voice, note.midi]);
    expect(last.sort()).toEqual([[0, n('A4')], [1, n('F#5')], [2, n('D5')], [BASS, n('D3')]].sort());
    expect(Math.max(...score.notes.map((note) => note.time))).toBeCloseTo(score.final, 10);
  });

  it('repeats the eight-note ground bass 28 times', () => {
    const bass = voice(BASS);
    expect(bass).toHaveLength(28 * 8 + 1);
    expect(GROUND).toEqual(['D3', 'A2', 'B2', 'F#2', 'G2', 'D2', 'G2', 'A2'].map(n));
    for (const [i, note] of bass.entries()) {
      expect(note.midi).toBe(GROUND[i % 8]);
      expect(stepOf(note.time)).toBe(i * 8);
    }
  });

  it('keeps a steady ♩=60 with fixed dynamics and stays in the violins’ written range', () => {
    expect(score.timeAtBar(2) - score.timeAtBar(1)).toBeCloseTo(4, 10);
    expect(score.final).toBeCloseTo(56 * 4, 10);
    expect(ENTRY).toBe(2 * STEPS_PER_BAR);
    for (const note of score.notes) {
      expect(note.velocity).toBeGreaterThan(0.3);
      expect(note.velocity).toBeLessThanOrEqual(1);
      if (note.voice < BASS) {
        expect(note.midi).toBeGreaterThanOrEqual(n('G3'));
        expect(note.midi).toBeLessThanOrEqual(n('D6'));
      }
    }
    for (let i = 1; i < score.notes.length; i++) expect(score.notes[i].time).toBeGreaterThanOrEqual(score.notes[i - 1].time);
    expect(buildScore().notes).toEqual(score.notes);
  });
});

describe('Fractal Canopy — a self-similar tree tuned by size', () => {
  it('tunes every plate by its length (free-free plate, f ∝ 1/L², one thickness for all)', () => {
    expect(PLATES).toHaveLength(TREE.length * SCALE.length);
    expect(TREE).toHaveLength(1 + 3 + 9 + 27);
    for (const plate of PLATES) {
      expect(barFrequency(plate.length, THICKNESS)).toBeCloseTo(midiToFrequency(plate.midi), 6);
      expect(plate.midi).toBe(38 + 12 * plate.branch.depth + SCALE[plate.k]);
    }
  });

  it('makes each branch the whole tree’s branch shrunk by 1/√2 — exactly one octave higher', () => {
    for (const b of TREE) {
      if (b.parent < 0) continue;
      const parent = TREE[b.parent];
      expect(b.length / parent.length).toBeCloseTo(RATIO, 12);
      expect(b.radius / parent.radius).toBeCloseTo(RATIO, 12);
      expect(length(sub(b.base, parent.tip))).toBeLessThan(1e-12);
      expect(branchRadius(parent, parent.length)).toBeCloseTo(b.radius, 12);
      for (let k = 0; k < SCALE.length; k++) {
        const child = PLATES[b.index * SCALE.length + k];
        const mother = PLATES[parent.index * SCALE.length + k];
        expect(child.length / mother.length).toBeCloseTo(RATIO, 9);
        expect(child.frequency / mother.frequency).toBeCloseTo(2, 9);
      }
    }
    // 枝の一番上の D と、子の枝の一番下の D は同じ大きさの板
    expect(plateOf([0], 8).length).toBeCloseTo(plateOf([0, 1], 0).length, 12);
  });

  it('keeps every plate clear of every other plate and branch, and above the plinth', () => {
    const hits: string[] = [];
    for (let i = 0; i < PLATES.length; i++) {
      for (let j = i + 1; j < PLATES.length; j++) if (obbOverlap(PLATES[i], PLATES[j], 0.004)) hits.push(`${i} ${j}`);
    }
    let lowest = Infinity;
    for (const plate of PLATES) {
      for (const b of TREE) {
        if (b === plate.branch) continue;
        for (let s = 0; s <= 1; s += 0.025) {
          const c = along(b.base, b.axis, s * b.length);
          if (sphereHitsPlate(c, branchRadius(b, s * b.length), plate)) hits.push(`${plate.index} / branch ${b.index}`);
        }
      }
      for (const end of [-1, 1]) lowest = Math.min(lowest, along(plate.center, plate.radial, end * plate.length / 2).y);
    }
    expect(hits).toEqual([]);
    expect(lowest).toBeGreaterThan(PLINTH.h + 0.15);
  }, 20000);

  it('lets every hammer swing through its whole lift without touching another plate', () => {
    const top = desiredTop(1);
    const hits: string[] = [];
    for (const lane of motion.lanes) {
      if (!lane.strikes.length) continue;
      for (let phi = 0; phi <= top; phi += 0.05) {
        const head = hammerHead(lane.plate, phi);
        for (const other of PLATES) {
          if (other === lane.plate) continue;
          if (sphereHitsPlate(head, lane.plate.headRadius, other)) hits.push(`${lane.plate.branch.path.join('.')}/${lane.plate.k} → ${other.branch.path.join('.')}/${other.k} @${phi.toFixed(2)}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});

describe('Fractal Canopy — one drum read three times', () => {
  it('drives every violin hammer from the same pins: reader k meets them 2k bars of turning later', () => {
    const pinOf = new Map(motion.pins.map((p) => [`${p.program.at}:${p.program.midi}`, p]));
    for (const strike of motion.strikes) {
      if (strike.voice === BASS) continue;
      const at = stepOf(strike.note.time) - ENTRY - strike.voice * CANON_LAG;
      const pin = pinOf.get(`${at}:${strike.note.midi}`)!;
      expect(pin).toBeDefined();
      expect(motion.drumAngle(strike.release) + pin.release).toBeCloseTo(readerAngle(strike.voice), 6);
      expect(motion.drumAngle(strike.liftStart) + pin.lift).toBeCloseTo(readerAngle(strike.voice), 6);
      expect(strike.top).toBe(pin.top);
      expect(TRACKS[pin.track]).toBeDefined();
    }
    expect(readerAngle(1) - readerAngle(0)).toBeCloseTo(2 * BAR_ANGLE, 12);
  });

  it('turns less than once, so no reader meets a pin twice, and each reader meets only its own notes', () => {
    const total = motion.drumAngle(score.final + TAIL) - motion.drumAngle(START_TIME);
    expect(total + readerAngle(2) - readerAngle(0)).toBeLessThan(2 * Math.PI);
    for (let v = 0; v < 3; v++) {
      const passed = motion.pins.filter((p) => readerAngle(v) - p.release <= motion.drumAngle(score.final + TAIL) &&
        readerAngle(v) - p.lift >= motion.drumAngle(START_TIME));
      expect(passed).toHaveLength(voice(v).length);
    }
  });

  it('turns the ground wheel once per two bars and plays the bass from its eight pins', () => {
    expect(motion.wheelPins).toHaveLength(8);
    const turn = motion.wheelAngle(score.timeAtBar(5)) - motion.wheelAngle(score.timeAtBar(3));
    expect(turn).toBeCloseTo(2 * Math.PI, 6);
  });

  it('brings every hammer onto its plate exactly at the written onset, and rebounds with less energy', () => {
    for (const strike of motion.strikes) {
      expect(strike.time).toBeCloseTo(strike.note.time, 9);
      const lane = motion.laneOf(strike.plate);
      const before = hammerAt(lane, strike.time - 1e-6);
      const after = hammerAt(lane, strike.time + 1e-6);
      expect(before.phi).toBeGreaterThan(-1e-6);
      expect(before.phi).toBeLessThan(1e-3);
      expect(before.omega).toBeLessThan(0);
      expect(after.omega).toBeGreaterThan(0);
      expect(Math.abs(after.omega)).toBeCloseTo(E * impactSpeed(strike.top), 2);
      expect(Math.abs(after.omega)).toBeLessThan(Math.abs(before.omega));
    }
  });

  it('never drives a hammer through its plate and gives each hammer time to settle', () => {
    for (const lane of motion.lanes) {
      for (let i = 1; i < lane.strikes.length; i++) expect(lane.strikes[i].liftStart).toBeGreaterThanOrEqual(lane.strikes[i - 1].settle - 1e-9);
      for (const s of lane.strikes) {
        for (let t = s.liftStart; t < s.settle + 0.05; t += 0.004) expect(hammerAt(lane, t).phi).toBeGreaterThan(-1e-6);
        expect(hammerAt(lane, s.settle - 1e-7).phi).toBeCloseTo(REST, 3);
      }
    }
  });

  it('lowers the weight steadily, never lifting it, and stops the drum after the last chord', () => {
    let previous = Infinity;
    for (let t = START_TIME; t <= score.final + TAIL; t += 0.25) {
      const y = motion.weight(t);
      expect(y).toBeLessThanOrEqual(previous + 1e-12);
      expect(y).toBeGreaterThan(0.3);
      previous = y;
    }
    const after = motion.drumAngle(score.final + 1);
    expect(motion.drumAngle(score.final + TAIL)).toBeCloseTo(after, 9);
    expect(motion.brake(START_TIME)).toBe(0);
    expect(motion.brake(0)).toBe(1);
    expect(motion.brake(score.final + 1)).toBe(0);
  });
});

describe('Fractal Canopy — sound and camera', () => {
  it('renders one bronze tone per pitch, without clipping', () => {
    const bank = renderSampleBank(score.notes);
    expect(bank.size).toBe(new Set(score.notes.map((note) => note.midi)).size);
    for (const tone of bank.values()) {
      let peak = 0;
      for (const x of tone) peak = Math.max(peak, Math.abs(x));
      expect(peak).toBeLessThan(1.6);
      expect(Number.isFinite(peak)).toBe(true);
    }
  });

  it('frames the machine from above the floor on every screen shape', () => {
    const camera = createCamera(score);
    for (const aspect of [390 / 844, 844 / 390, 1440 / 900]) {
      for (let t = START_TIME; t <= score.final + TAIL; t += 3) {
        camera.update(t, aspect, false);
        expect(Number.isFinite(camera.cam.position.length())).toBe(true);
        expect(camera.cam.position.y).toBeGreaterThan(0.2);
      }
    }
    expect(DEPTHS).toBe(4);
  });
});

// --- 幾何の判定 ---

function axes(p: Plate) {
  return { u: [p.radial, p.tangent, p.normal], h: [p.length / 2, p.width / 2, THICKNESS / 2] };
}

function obbOverlap(a: Plate, b: Plate, margin: number): boolean {
  // 外接球が離れていれば交わらない
  if (length(sub(b.center, a.center)) > (a.length + a.width + b.length + b.width) / 2 + margin) return false;
  const A = axes(a);
  const B = axes(b);
  const d = sub(b.center, a.center);
  const tests: Vec3[] = [...A.u, ...B.u];
  for (const u of A.u) for (const v of B.u) if (length(cross(u, v)) > 1e-6) tests.push(cross(u, v));
  for (const axis of tests) {
    const k = length(axis);
    const ra = A.u.reduce((s, u, i) => s + A.h[i] * Math.abs(dot(u, axis)), 0) / k;
    const rb = B.u.reduce((s, u, i) => s + B.h[i] * Math.abs(dot(u, axis)), 0) / k;
    if (Math.abs(dot(d, axis)) / k > ra + rb + margin) return false;
  }
  return true;
}

function sphereHitsPlate(c: Vec3, r: number, p: Plate): boolean {
  const d = sub(c, p.center);
  if (length(d) > r + (p.length + p.width) / 2) return false;
  const { u, h } = axes(p);
  let dist2 = 0;
  for (let i = 0; i < 3; i++) {
    const x = dot(d, u[i]);
    const out = Math.max(0, Math.abs(x) - h[i]);
    dist2 += out * out;
  }
  return dist2 < r * r;
}
