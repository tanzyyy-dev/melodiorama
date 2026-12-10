import { describe, expect, it } from 'vitest';
import { midiToFrequency, noteNameToMidi } from '../src/core/timeline/types';
import {
  CUT_TC,
  START_TIME,
  attackOf,
  buildChoreography,
  decayOf,
  rimPoint,
  rubAngle,
  rubLevel,
} from '../src/works/0004-glass-reverie/choreography';
import { LOOP_START, loopSeconds, synthesizeGlass } from '../src/works/0004-glass-reverie/instrument';
import {
  BOWL_WALL,
  COLUMN_R,
  FINIAL_R,
  FINIAL_Y,
  GOBLET_WALL,
  TABLE_R,
  TIER_PLATE_T,
  TIER_Y,
  buildLayout,
  plateRadius,
  profileRadius,
  shellFrequency,
  wetFrequency,
} from '../src/works/0004-glass-reverie/layout';
import {
  BAR_TEMPI,
  PERFORMANCE_ORDER,
  SOURCE_BARS,
  VOICE_MELODY,
  buildTraumereiScore,
  parseSourceBar,
} from '../src/works/0004-glass-reverie/score';

const score = buildTraumereiScore();
const notes = score.timeline.notes;
const layout = buildLayout(notes.map((n) => n.midi));
const choreo = buildChoreography(notes, layout);
const midis = (s: string) => s.split(/\s+/).map(noteNameToMidi);
const melodyOf = (bar: number) => notes.filter((n) => n.bar === bar && n.voice === VOICE_MELODY).map((n) => n.midi);

describe('Träumerei score data', () => {
  it('has a pickup and 24 bars of 4/4, with bars 1-8 repeated (32 bars performed)', () => {
    expect(SOURCE_BARS).toHaveLength(25);
    expect(PERFORMANCE_ORDER).toHaveLength(32);
    for (let b = 0; b < SOURCE_BARS.length; b++) {
      for (const n of parseSourceBar(b)) expect(n.pos + n.units).toBeLessThanOrEqual(b === 0 ? 4 : 37);
    }
    expect(notes).toHaveLength(454);
    expect(notes[0].time).toBe(0);
    expect(notes[0].midi).toBe(noteNameToMidi('C4'));
  });

  it('opens with the famous rising line over F major, and ends on an F major chord', () => {
    expect(melodyOf(1)).toEqual(midis('F4 E4 F4 A4'));
    expect(melodyOf(2)).toEqual(midis('C5 F5 F5 E5 D5'));
    const final = notes.filter((n) => n.bar === 32 && n.step === 8).map((n) => n.midi).sort((a, b) => a - b);
    expect(final).toEqual(midis('F2 A3 F4'));
  });

  it('plays the repeat of bars 1-8 with the same notes', () => {
    const sig = (n: (typeof notes)[number], offset: number) => `${n.bar - offset}:${n.step}:${n.midi}:${n.voice}`;
    expect(notes.filter((n) => n.bar >= 9 && n.bar <= 16).map((n) => sig(n, 8))).toEqual(notes.filter((n) => n.bar >= 1 && n.bar <= 8).map((n) => sig(n, 0)));
  });

  it('follows the tempo of the edition: ♩=56 with written ritardandos and fermatas', () => {
    const barLen = (b: number) => score.timeOfBar(b + 1) - score.timeOfBar(b);
    expect(barLen(1)).toBeCloseTo((4 * 60) / 56, 9);
    // 第 8 小節 (演奏順の 8・16) は ritard.
    expect(barLen(8)).toBeGreaterThan(barLen(7) * 1.3);
    expect(barLen(16)).toBeCloseTo(barLen(8), 9);
    // 最後の小節は大きく遅くなる
    const lastBar = score.tempo.timeAt(4 + 32 * 16) - score.timeOfBar(32);
    expect(lastBar).toBeGreaterThan(2 * barLen(1));
    for (const v of Object.values(BAR_TEMPI)) expect(v).toHaveLength(8);
  });

  it('is time-ordered and deterministic, with fixed velocities', () => {
    for (let i = 1; i < notes.length; i++) expect(notes[i].time).toBeGreaterThanOrEqual(notes[i - 1].time);
    expect(buildTraumereiScore().timeline.notes).toEqual(notes);
    for (const n of notes) {
      expect(n.release).toBeGreaterThan(n.time);
      expect(n.velocity).toBeGreaterThan(0.3);
      expect(n.velocity).toBeLessThanOrEqual(0.85);
    }
  });
});

describe('Glass harp layout (pitch from size and water)', () => {
  const glasses = layout.glasses;

  it('has one glass per pitch, tuned exactly by its size and its water', () => {
    expect(glasses).toHaveLength(new Set(notes.map((n) => n.midi)).size);
    for (const g of glasses) {
      const dry = shellFrequency(g.wall, g.radius);
      expect(dry).toBeCloseTo(g.dryFrequency, 6);
      const cents = 1200 * Math.log2(wetFrequency(dry, g.fill) / midiToFrequency(g.midi));
      expect(Math.abs(cents)).toBeLessThan(0.01);
    }
  });

  it('bigger glasses sound lower, and more water sounds lower', () => {
    for (const a of glasses) {
      for (const b of glasses) {
        if (a.kind !== b.kind) continue;
        if (a.radius > b.radius + 1e-9) expect(a.dryFrequency).toBeLessThan(b.dryFrequency);
        if (a.group === b.group && a.fill > b.fill) expect(a.midi).toBeLessThan(b.midi);
      }
      expect(a.wall).toBe(a.kind === 'bowl' ? BOWL_WALL : GOBLET_WALL);
      // どのグラスにも水が入っていて、あふれない
      expect(a.fill).toBeGreaterThan(0.5);
      expect(a.fill).toBeLessThan(0.95);
    }
  });

  it('glasses on the same tier never touch; bowls stay clear of the tier above; all stand on their shelf', () => {
    for (const a of glasses) {
      for (const b of glasses) {
        if (a.index >= b.index || a.ring !== b.ring) continue;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius + 0.04);
      }
      const r = Math.hypot(a.x, a.z);
      if (a.ring === 0) {
        expect(r - a.radius).toBeGreaterThan(plateRadius(layout, 1) + 0.03);
        expect(r + a.radius).toBeLessThan(TABLE_R);
      } else {
        expect(r + a.radius * 0.7).toBeLessThan(plateRadius(layout, a.ring as 1 | 2));
        expect(a.standY).toBeCloseTo(TIER_Y[a.ring] + TIER_PLATE_T / 2, 9);
      }
      if (a.ring === 1) expect(r - a.radius).toBeGreaterThan(plateRadius(layout, 2) + 0.03);
      if (a.ring === 1) expect(a.rimY).toBeLessThan(TIER_Y[2] - 0.02);
    }
  });

  it('the scale climbs tier by tier, left to right around each ring', () => {
    for (let i = 1; i < glasses.length; i++) {
      expect(glasses[i].midi).toBeGreaterThan(glasses[i - 1].midi);
      expect(glasses[i].ring).toBeGreaterThanOrEqual(glasses[i - 1].ring);
      if (glasses[i].ring === glasses[i - 1].ring) expect(glasses[i].angle).toBeLessThan(glasses[i - 1].angle);
    }
  });
});

describe('Fairy choreography', () => {
  it('every note is played by rubbing its own glass, for exactly its duration', () => {
    const covered = new Set(choreo.rubs.flatMap((r) => r.notes.map((n) => n.id)));
    expect(covered.size).toBe(notes.length);
    for (const r of choreo.rubs) {
      for (const n of r.notes) {
        expect(r.glass.midi).toBe(n.midi);
        expect(n.time).toBeGreaterThanOrEqual(r.start - 1e-9);
        expect(n.release).toBeLessThanOrEqual(r.end + 1e-9);
      }
      expect(r.start).toBe(r.notes[0].time);
    }
  });

  it('a fairy is on the rim exactly at each onset, and stays on it, circling, while the note sounds', () => {
    for (const f of choreo.fairies) {
      for (const r of f.rubs) {
        for (const u of [0, 0.3, 0.7, 1]) {
          const t = r.start + u * (r.end - r.start);
          const p = choreo.fairyPosition(f, t);
          expect(p.distanceTo(rimPoint(r.glass, rubAngle(r, t)))).toBeLessThan(1e-9);
        }
        expect(choreo.fairyRub(f, r.start + 1e-6)).toBe(r);
      }
    }
  });

  it('a fairy never plays two glasses at once, and the glass is never rubbed by two fairies', () => {
    for (const f of choreo.fairies) {
      for (let i = 1; i < f.rubs.length; i++) expect(f.rubs[i].start).toBeGreaterThanOrEqual(f.rubs[i - 1].end - 1e-9);
    }
    for (const list of choreo.rubsByGlass) {
      for (let i = 1; i < list.length; i++) expect(list[i].start).toBeGreaterThanOrEqual(list[i - 1].end - 1e-9);
    }
  });

  it('fairies fly smoothly (no jumps) and never pass through the table, the shelves, the column or a glass', () => {
    const dt = 1 / 60;
    for (const f of choreo.fairies) {
      let prev = choreo.fairyPosition(f, START_TIME);
      for (let t = START_TIME + dt; t < choreo.allHome + 4; t += dt) {
        const p = choreo.fairyPosition(f, t);
        expect(p.distanceTo(prev) / dt).toBeLessThan(8);
        prev = p;
        const r = Math.hypot(p.x, p.z);
        expect(p.y).toBeGreaterThan(0.02);
        for (const ring of [1, 2] as const) {
          if (r < plateRadius(layout, ring) + 0.02) expect(Math.abs(p.y - TIER_Y[ring])).toBeGreaterThan(TIER_PLATE_T / 2 + 0.01);
        }
        if (p.y < FINIAL_Y + FINIAL_R + 0.02) expect(r).toBeGreaterThan(p.y < FINIAL_Y - FINIAL_R ? COLUMN_R + 0.015 : FINIAL_R + 0.015);
        for (const g of layout.glasses) {
          const d = Math.hypot(p.x - g.x, p.z - g.z);
          if (p.y > g.bottomY - 0.02 && p.y < g.rimY - 0.005) {
            const wall = profileRadius(p.y - g.bottomY, g.depth) * g.radius;
            expect(Math.abs(d - wall)).toBeGreaterThan(0.004);
          }
        }
      }
    }
  }, 120_000);

  it('the glass sounds only while and after it is rubbed, with the same envelope as the audio', () => {
    for (const r of choreo.rubs.slice(0, 80)) {
      expect(rubLevel(r, r.start - 0.01)).toBe(0);
      const a = attackOf(r.glass.midi);
      expect(rubLevel(r, r.start + a)).toBeCloseTo(r.velocity * (1 - Math.exp(-1)), 9);
      const held = r.velocity * (1 - Math.exp(-(r.end - r.start) / a));
      const d = decayOf(r.glass.midi);
      if (!r.next || r.next.start > r.end + d) expect(rubLevel(r, r.end + d)).toBeCloseTo(held * Math.exp(-1), 9);
      if (r.next) expect(rubLevel(r, r.next.start + 5 * CUT_TC)).toBeLessThan(0.01);
    }
  });

  it('renders finite, loopable glass tones with headroom', () => {
    for (const g of [layout.glasses[0], layout.glasses[15], layout.glasses[layout.glasses.length - 1]]) {
      const sr = 22050;
      const { data, loopStart, loopEnd } = synthesizeGlass(g, sr);
      expect(loopEnd - loopStart).toBe(loopSeconds(g.midi));
      expect(loopStart).toBeCloseTo(LOOP_START, 3);
      let peak = 0;
      for (const x of data) {
        expect(Number.isFinite(x)).toBe(true);
        peak = Math.max(peak, Math.abs(x));
      }
      expect(peak).toBeLessThan(0.5);
      // ループの終わりは始まりにつながる (各成分がループ長に整数回入る)
      const s0 = Math.round(loopStart * sr);
      expect(Math.abs(data[data.length - 1] - data[s0 - 1])).toBeLessThan(2e-3);
    }
  });
});
