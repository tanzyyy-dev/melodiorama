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
import {
  TIER1_ENGAGE,
  TIER2_ENGAGE,
  TIERS_RELEASE,
  clutchLever,
  gearAngle,
  pumpFlow,
  pumpPinionAngle,
  tier1,
  tier2,
} from '../src/works/0003-candle-pyramid/drive';
import { synthesizeTooth, toothLevel } from '../src/works/0003-candle-pyramid/instrument';
import { FALL_TIME, SINK_SPEED, TROUGH_Y, TUBE_FLOW, buildSnow } from '../src/works/0003-candle-pyramid/snow';
import {
  BEAM_H,
  BLADE_TILT,
  BLADE_WIDTH,
  CANDLE_R,
  COLLAR_TOP,
  COMB_LIFT,
  DISC_R,
  FIGURE_TOP,
  FLAME_ROOT_Y,
  FRAME_ANGLES,
  FRAME_POST_R,
  FRAME_R,
  GEARS,
  GEAR_MODULE,
  GEAR_PLATE_R,
  GEAR_PLATE_THICK,
  GLOBE_RI,
  GLOBE_RO,
  GLOBE_Y,
  IDLER_AXLES,
  MESHES,
  MID_BEAM_Y,
  PUMP_R,
  PUMP_TEETH,
  RIM_TEETH,
  TIER1_R,
  TIER1_RATIO,
  TIER1_Y,
  TIER2_R,
  TIER2_RATIO,
  TIER2_Y,
  TOP_BEAM_Y,
  TOP_Y,
  WHEEL_R,
  WHEEL_Y,
  WICK_LENGTH,
  WICK_TOP,
  candleAngle,
  globeRadiusAt,
  pitchRadius,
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

describe('Candle Pyramid: flames, gears, clutches and frame', () => {
  it('each flame is rooted on its wick', () => {
    expect(FLAME_ROOT_Y).toBeLessThan(WICK_TOP);
    expect(FLAME_ROOT_Y).toBeGreaterThan(WICK_TOP - WICK_LENGTH);
  });

  const axleOf = (body: string): { x: number; z: number }[] => {
    if (body === 'shaft' || body === 'sleeveA' || body === 'sleeveB') return [{ x: 0, z: 0 }];
    if (body === 'idlerA') return [IDLER_AXLES.idlerA, IDLER_AXLES.idlerA2];
    return [IDLER_AXLES[body as 'idlerC' | 'idlerD']];
  };
  const gears = Object.values(GEARS);

  it('meshing gears sit at the sum of their pitch radii; others never touch', () => {
    for (const [a, b] of MESHES) {
      const ga = GEARS[a];
      const gb = GEARS[b];
      expect(ga.y).toBe(gb.y);
      for (const pa of axleOf(ga.body))
        for (const pb of axleOf(gb.body)) expect(Math.hypot(pa.x - pb.x, pa.z - pb.z)).toBeCloseTo(pitchRadius(ga.teeth) + pitchRadius(gb.teeth), 12);
    }
    const meshes = new Set(MESHES.map(([a, b]) => `${a}-${b}`));
    const outer = (n: number) => pitchRadius(n) + GEAR_MODULE;
    for (const ga of gears)
      for (const gb of gears) {
        if (ga === gb || ga.y !== gb.y || ga.body === gb.body) continue;
        if (meshes.has(`${ga.name}-${gb.name}`) || meshes.has(`${gb.name}-${ga.name}`)) continue;
        for (const pa of axleOf(ga.body))
          for (const pb of axleOf(gb.body)) expect(Math.hypot(pa.x - pb.x, pa.z - pb.z)).toBeGreaterThan(outer(ga.teeth) + outer(gb.teeth));
      }
    // 中間歯車の軸は、自分の歯車のない高さで他の歯車に触れない
    for (const body of ['idlerA', 'idlerC', 'idlerD'] as const) {
      const own = gears.filter((g) => g.body === body);
      const lowest = Math.min(...own.map((g) => g.y));
      for (const other of gears) {
        if (other.body === body || other.y < lowest) continue;
        if (Math.abs(other.y - own[0].y) > 0.5) continue; // 別の歯車箱
        for (const pa of axleOf(body))
          for (const pb of axleOf(other.body)) expect(Math.hypot(pa.x - pb.x, pa.z - pb.z)).toBeGreaterThan(outer(other.teeth) + 0.008);
      }
    }
  });

  it('gear angles follow the tooth ratios: the lower tier turns 3× forward, the upper 3.6× backward', () => {
    expect(TIER1_RATIO).toBe(3);
    expect(TIER2_RATIO).toBeCloseTo(-3.6, 12);
    const bodyAngle: Record<string, (t: number) => number> = {
      shaft: (t) => gearAngle('shaft', t),
      idlerA: (t) => gearAngle('idlerA', t),
      idlerC: (t) => gearAngle('idlerC', t),
      idlerD: (t) => gearAngle('idlerD', t),
      sleeveA: (t) => gearAngle('clutchA', t),
      sleeveB: (t) => gearAngle('clutchB', t),
    };
    for (const t of [3, 40, 80]) {
      for (const [a, b] of MESHES) {
        const ga = GEARS[a];
        const gb = GEARS[b];
        // 外接する歯車: 周速が等しく向きが逆
        expect(bodyAngle[ga.body](t) * pitchRadius(ga.teeth)).toBeCloseTo(-bodyAngle[gb.body](t) * pitchRadius(gb.teeth), 9);
      }
    }
    expect(pumpPinionAngle(20) * pitchRadius(PUMP_TEETH)).toBeCloseTo(-discAngle(20) * pitchRadius(RIM_TEETH), 9);
    expect(PUMP_R).toBeCloseTo(pitchRadius(RIM_TEETH) + pitchRadius(PUMP_TEETH), 12);
  });

  it('the clutches are worked by the stop wheel at the start of verses 2 and 3, and released at the end', () => {
    expect(TIER1_ENGAGE).toBeCloseTo(ch.stopSteps[1], 12);
    expect(TIER2_ENGAGE).toBeCloseTo(ch.stopSteps[2], 12);
    expect(TIERS_RELEASE).toBeCloseTo(ch.stopSteps[3], 12);
    for (const ts of [TIER1_ENGAGE, TIER2_ENGAGE, TIERS_RELEASE]) expect(angularVelocity(ts - 0.5)).toBe(OMEGA);
    expect(clutchLever(TIER1_ENGAGE - 0.5, TIER1_ENGAGE)).toBe(0);
    expect(clutchLever(TIER1_ENGAGE + 0.5, TIER1_ENGAGE)).toBe(1);
    expect(clutchLever(TIERS_RELEASE + 0.5, TIER1_ENGAGE)).toBe(0);
  });

  it('the tiers start still, speed up smoothly to the gear speed, never reverse, and coast to rest', () => {
    for (const [fn, ratio, engage] of [
      [tier1, TIER1_RATIO, TIER1_ENGAGE],
      [tier2, TIER2_RATIO, TIER2_ENGAGE],
    ] as const) {
      const full = Math.abs(ratio * OMEGA);
      const dt = 0.01;
      let prev = fn(START_TIME);
      let angleSum = 0;
      for (let t = START_TIME + dt; t < last + 18; t += dt) {
        const s = fn(t);
        // 歯車より速く回らず、向きが変わらない
        expect(Math.abs(s.omega)).toBeLessThanOrEqual(full + 1e-12);
        expect(s.omega * ratio).toBeGreaterThanOrEqual(0);
        // 速さは連続 (急な変化がない)
        expect(Math.abs(s.omega - prev.omega)).toBeLessThan(full * 0.02);
        angleSum += ((s.omega + prev.omega) / 2) * dt;
        prev = s;
      }
      expect(Math.abs(fn(engage - 0.01).omega)).toBe(0);
      expect(Math.abs(fn(engage - 0.01).angle)).toBe(0);
      expect(Math.abs(fn(engage + 4).omega)).toBeCloseTo(full, 12);
      expect(Math.abs(fn(last + 18).omega)).toBe(0);
      // 角度は角速度の積分
      expect(fn(last + 18).angle).toBeCloseTo(angleSum, 3);
    }
  }, 60_000);

  it('the frame, the tiers, the wheel and the glass never touch', () => {
    // 人形は梁の下、上段の板は中段の梁の上
    expect(TIER1_Y + FIGURE_TOP).toBeLessThan(MID_BEAM_Y - BEAM_H / 2);
    expect(TIER2_Y + FIGURE_TOP).toBeLessThan(TOP_BEAM_Y - BEAM_H / 2 - GEAR_PLATE_THICK);
    expect(TIER2_Y - 0.1).toBeGreaterThan(MID_BEAM_Y + BEAM_H / 2 + 0.01 + 0.03);
    // 歯車箱は人形の内側
    const extent = Math.max(...gears.flatMap((g) => axleOf(g.body).map((p) => Math.hypot(p.x, p.z) + pitchRadius(g.teeth) + GEAR_MODULE)));
    expect(extent).toBeLessThan(TIER2_R - 0.3 - 0.17);
    expect(extent).toBeLessThan(GEAR_PLATE_R);
    // 羽根車は上の梁の上
    expect(WHEEL_Y - (BLADE_WIDTH / 2) * Math.sin(BLADE_TILT)).toBeGreaterThan(TOP_BEAM_Y + BEAM_H / 2 + 0.05);
    // 柱は円盤 (止めピンの先)・段・ろうそくに触れない
    const postIn = FRAME_R - FRAME_POST_R - 0.03;
    expect(postIn).toBeGreaterThan(DISC_R + 0.08 + 0.012);
    expect(postIn).toBeGreaterThan(TIER1_R + 0.02);
    for (const a of FRAME_ANGLES)
      for (let i = 0; i < 8; i++) {
        const c = candleAngle(i);
        const d = Math.hypot(FRAME_R * Math.cos(a) - CANDLE_R * Math.cos(c), FRAME_R * Math.sin(a) - CANDLE_R * Math.sin(c));
        expect(d).toBeGreaterThan(0.14 + FRAME_POST_R + 0.03 + 0.1);
      }
    // 内側のガラスは、羽根の先・柱・ろうそく立て・星に触れない
    const tip = Math.hypot(WHEEL_R, (BLADE_WIDTH / 2) * Math.cos(BLADE_TILT));
    const dy = (BLADE_WIDTH / 2) * Math.sin(BLADE_TILT);
    for (const y of [WHEEL_Y - dy, WHEEL_Y + dy]) expect(tip).toBeLessThan(globeRadiusAt(GLOBE_RI, y) - 0.05);
    expect(FRAME_R + 0.05).toBeLessThan(globeRadiusAt(GLOBE_RI, TOP_BEAM_Y + BEAM_H / 2) - 0.05);
    expect(CANDLE_R + 0.14).toBeLessThan(globeRadiusAt(GLOBE_RI, COLLAR_TOP) - 0.05);
    expect(TOP_Y + 0.12 + 0.26).toBeLessThan(GLOBE_Y + GLOBE_RI - 0.2);
  });
});

describe('Candle Pyramid: snow in the globe', () => {
  const end = last + 18;
  const snow = buildSnow(end + 1);
  const p = { x: 0, y: 0, z: 0 };
  const q = { x: 0, y: 0, z: 0 };

  it('every flake stays between the two glass walls, above the collar', () => {
    for (let t = START_TIME; t <= end; t += 0.25) {
      for (let i = 0; i < snow.count; i++) {
        snow.position(i, t, p);
        const r = Math.hypot(p.x, p.y - GLOBE_Y, p.z);
        expect(r).toBeGreaterThan(GLOBE_RI + 0.015);
        expect(r).toBeLessThan(GLOBE_RO - 0.015);
        expect(p.y).toBeGreaterThanOrEqual(COLLAR_TOP);
      }
    }
  }, 60_000);

  it('flakes rise only inside a lift tube while the pump runs, and sink no faster than their settling speed', () => {
    const dt = 1 / 30;
    let rose = 0;
    for (let t = START_TIME; t < end; t += dt) {
      for (let i = 0; i < snow.count; i++) {
        snow.position(i, t, p);
        snow.position(i, t + dt, q);
        // 位置は飛ばない
        expect(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)).toBeLessThan(TUBE_FLOW * dt * 1.5);
        if (q.y > p.y + 1e-9) {
          rose++;
          // (管の出口に着いた瞬間を含む: 刻みの始めか終わりのどちらかで管の中)
          expect([snow.phase(i, t), snow.phase(i, t + dt)]).toContain('lift');
          expect(Math.max(pumpFlow(t), pumpFlow(t + dt))).toBeGreaterThan(0);
        } else if (snow.phase(i, t) === 'fall' && snow.phase(i, t + dt) === 'fall') {
          expect((p.y - q.y) / dt).toBeLessThanOrEqual(SINK_SPEED * 1.01);
        }
      }
    }
    expect(rose).toBeGreaterThan(1000);
  }, 60_000);

  it('the snow rests until the music starts, falls throughout, and has settled by the end', () => {
    for (let i = 0; i < snow.count; i++) {
      snow.position(i, START_TIME, p);
      snow.position(i, -1, q);
      expect(q).toEqual(p);
      expect(snow.phase(i, end)).toBe('pile');
      expect(p.y).toBeCloseTo(TROUGH_Y, 12);
    }
    for (const t of [20, 50, 85]) {
      const falling = Array.from({ length: snow.count }, (_, i) => snow.phase(i, t)).filter((x) => x === 'fall').length;
      expect(falling).toBeGreaterThan(snow.count * 0.4);
    }
    expect(FALL_TIME + TIERS_RELEASE + 6).toBeLessThan(end);
  });
});
