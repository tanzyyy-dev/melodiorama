import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { midiToFrequency, noteNameToMidi } from '../src/core/timeline/types';
import { CameraRig } from '../src/works/0005-rolling-minuet/camera';
import { START_TIME, ballPosition, buildChoreography, findSeg, type Track } from '../src/works/0005-rolling-minuet/choreography';
import { LOOP_R, reflectionResidual } from '../src/works/0005-rolling-minuet/course';
import { synthesizeBar } from '../src/works/0005-rolling-minuet/instrument';
import {
  BOWL_BALL_DY,
  BOWL_R,
  HOLE_R,
  LIFT_R,
  MAG_R,
  bowlY,
  buildLayout,
  melodyBarLength,
  bassBarLength,
  BASS_MIDIS,
} from '../src/works/0005-rolling-minuet/layout';
import { barBox, buildParts, deckRect, distToBox, distToSegment, distToTubeWall, localXZ } from '../src/works/0005-rolling-minuet/parts';
import { BALL_R, E_BAR, G, ROLL_ENERGY } from '../src/works/0005-rolling-minuet/physics';
import { BASS_A, BASS_B, MELODY_A, MELODY_B, VOICE_BASS, VOICE_MELODY, buildMinuetScore, parseVoice } from '../src/works/0005-rolling-minuet/score';

/** 全曲を細かく走査するテスト (CI の遅い環境でも終わるように) */
const SWEEP = 180000;

const score = buildMinuetScore();
const notes = score.timeline.notes;
const layout = buildLayout(notes);
const ch = buildChoreography(notes, layout);
const parts = buildParts(layout);
const melody = notes.filter((n) => n.voice === VOICE_MELODY);
const pos = (track: Track, t: number) => {
  const p = new Vector3();
  const visible = ballPosition(ch, track, t, p);
  return { p, visible };
};

describe('Minuet in G score data', () => {
  it('has 16 + 16 bars of 3/4, each section played twice (64 bars, 406 notes)', () => {
    for (const v of [MELODY_A, MELODY_B, BASS_A, BASS_B]) expect(parseVoice(v).endUnit).toBe(16 * 6);
    expect(notes).toHaveLength(406);
    expect(melody).toHaveLength(2 * 64 + 2 * 62);
    expect(notes[0].time).toBe(0);
    expect(melody[0].midi).toBe(noteNameToMidi('D5'));
    // 最後の和音: G3・B3・D4 の上に G4
    const last = notes.filter((n) => n.time === notes[notes.length - 1].time).map((n) => n.midi);
    expect(last.sort((a, b) => a - b)).toEqual(['G2'].map(noteNameToMidi));
    const finalBar = notes.filter((n) => n.bar === 64).map((n) => n.midi);
    expect(finalBar).toContain(noteNameToMidi('G4'));
  });

  it('keeps a constant tempo (quarter = 100) so the two passes of a section run on the same clock', () => {
    const a1 = melody.filter((n) => n.bar <= 16).map((n) => n.time);
    const a2 = melody.filter((n) => n.bar > 16 && n.bar <= 32).map((n) => n.time - 28.8);
    expect(a2).toHaveLength(a1.length);
    a1.forEach((t, i) => expect(a2[i]).toBeCloseTo(t, 9));
  });
});

describe('Rolling Minuet: the melody is played by balls bouncing down courses', () => {
  it('strikes every note exactly once, at its time, with the ball on the bar', { timeout: SWEEP }, () => {
    expect(ch.strikes).toHaveLength(notes.length);
    const key = (time: number, midi: number) => `${Math.round(time * 1e6)}:${midi}`;
    expect(ch.strikes.map((s) => key(s.time, s.midi)).sort()).toEqual(notes.map((n) => key(n.time, n.midi)).sort());
    layout.runs.forEach((run, j) => {
      const track = ch.runTracks[j];
      run.course.hits.forEach((h, i) => {
        expect(run.t0 + h.time).toBeCloseTo(run.notes[i].time, 9);
        expect(h.midi).toBe(run.notes[i].midi);
        expect(pos(track, run.t0 + h.time).p.distanceTo(h.pos)).toBeLessThan(1e-6);
      });
    });
  });

  it('bounces by the law of reflection: normal speed × e, tangential speed kept, never gaining energy', () => {
    for (const c of layout.courses) {
      for (const h of c.hits) {
        const scale = h.vIn.lengthSq();
        expect(Math.abs(reflectionResidual(h.vIn, h.vOut, E_BAR))).toBeLessThan(1e-9 * scale);
        expect(h.vIn.dot(h.normal)).toBeLessThan(0);
        expect(h.vOut.dot(h.normal)).toBeGreaterThan(0);
        const vn = h.vIn.dot(h.normal);
        const tIn = h.vIn.clone().addScaledVector(h.normal, -vn);
        const tOut = h.vOut.clone().addScaledVector(h.normal, -h.vOut.dot(h.normal));
        expect(tOut.distanceTo(tIn)).toBeLessThan(1e-9);
        expect(h.vOut.dot(h.normal)).toBeCloseTo(-E_BAR * vn, 9);
        expect(h.vOut.length()).toBeLessThan(h.vIn.length());
        // 音板は上を向いている (球は上から当たる)
        expect(h.normal.y).toBeGreaterThan(0.3);
      }
    }
  });

  it('only falls freely between bars, and rolls on rails by energy conservation', { timeout: SWEEP }, () => {
    for (const c of layout.courses) {
      for (let i = 0; i < c.segs.length; i++) {
        const s = c.segs[i];
        if (s.kind === 'rail') {
          const r = s.rail;
          expect(r.minSpeed).toBeGreaterThan(0.05);
          for (let k = 0; k < r.points.length; k++) {
            const v2 = r.v0 * r.v0 + (2 * G * (r.points[0].y - r.points[k].y)) / ROLL_ENERGY;
            expect(r.speed[k]).toBeCloseTo(Math.sqrt(v2), 9);
          }
          // 飛んできた球の速さのまま (失うことはあっても増えずに) レールに乗る
          const prev = c.segs[i - 1];
          if (prev.kind !== 'rail') {
            const tau = prev.t1 - prev.t0;
            const vIn = new Vector3(prev.v0.x, prev.v0.y - G * tau, prev.v0.z);
            expect(r.v0).toBeLessThanOrEqual(vIn.length() + 1e-9);
            // 口の向きは飛んでくる向きにそろっている
            const mouth = r.points[1].clone().sub(r.points[0]).normalize();
            expect(mouth.dot(vIn.normalize())).toBeGreaterThan(0.99);
          }
          expect(s.t1 - s.t0).toBeCloseTo(r.duration, 9);
        } else if (i > 0 && c.segs[i - 1].kind === 'rail') {
          const prev = c.segs[i - 1];
          if (prev.kind !== 'rail') throw new Error('unreachable');
          expect(s.p0.distanceTo(prev.rail.points[prev.rail.points.length - 1])).toBeLessThan(1e-9);
          expect(s.v0.distanceTo(prev.rail.exitVelocity())).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('carries the ball around the loop-the-loop fast enough to stay on the track at the top', () => {
    const loops = layout.courses.filter((c) => c.exit === 'loop');
    expect(loops.length).toBeGreaterThan(0);
    for (const c of loops) {
      const r = c.rails[c.rails.length - 1].rail;
      const end = r.time.findIndex((t) => t >= c.gimmickEndTime - c.segs.find((s) => s.kind === 'rail' && s.rail === r)!.t0);
      let top = 0;
      for (let k = 1; k < end; k++) if (r.points[k].y > r.points[top].y) top = k;
      // 頂上では遠心力が重力より大きい: v² / R ≥ g
      expect((r.speed[top] * r.speed[top]) / LOOP_R).toBeGreaterThan(G * 1.1);
    }
  });

  it('keeps every ball on a continuous timeline (no jumps between segments)', { timeout: SWEEP }, () => {
    for (const track of ch.tracks) {
      for (let i = 1; i < track.segs.length; i++) {
        const a = track.segs[i - 1];
        const b = track.segs[i];
        expect(b.t0).toBeCloseTo(a.t1, 9);
        if (a.k === 'hidden' || b.k === 'hidden' || a.k === 'lift' || b.k === 'lift') continue;
        const p0 = pos(track, b.t0 - 1e-9).p;
        const p1 = pos(track, b.t0 + 1e-9).p;
        // 分配レールの口から管へ落ちるところは、真上から落ちる (口の中心と管の中心のずれは数 mm)
        expect(p0.distanceTo(p1)).toBeLessThan(b.k === 'fall' && a.k === 'rail' ? 0.008 : 1e-4);
      }
    }
  });
});

describe('Rolling Minuet: nothing passes through anything', () => {
  it('lays the courses of a tier side by side without overlapping, and keeps the magazines clear', () => {
    for (const a of layout.courses) {
      for (const b of layout.courses) {
        if (a === b) continue;
        const r = deckRect(b);
        for (const h of a.hits) {
          if (Math.abs(h.pos.y - b.deckY) > 0.8) continue;
          const [x, z] = localXZ(b, h.pos);
          expect(x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1).toBe(false);
        }
      }
      // 下の段の弾倉の管は、上の段の台の外を通る
      for (const st of layout.stations) {
        if (st.gate.y > a.deckY) continue;
        const r = deckRect(a);
        const [x, z] = localXZ(a, st.gate);
        expect(x > r.x0 - 0.03 && x < r.x1 + 0.03 && z > r.z0 - 0.03 && z < r.z1 + 0.03).toBe(false);
      }
    }
  });

  it('keeps each melody ball clear of every bar, post, deck, rail and tube except where it is meant to touch', { timeout: SWEEP }, () => {
    const bad: string[] = [];
    const p = new Vector3();
    layout.runs.forEach((run, j) => {
      const track = ch.runTracks[j];
      const c = run.course;
      for (let t = run.t0 + c.releaseTime + 0.02; t < run.t0 + c.endTime; t += 0.004) {
        ballPosition(ch, track, t, p);
        const seg = findSeg(track, t);
        for (const b of parts.bars) {
          if (b.kind === 'melody' && b.course === c.index && Math.abs(t - run.t0 - c.hits[b.index].time) < 0.012) continue;
          if (distToBox(barBox(b), p) < BALL_R - 1e-3) bad.push(`bar ${b.course}:${b.index} run ${j} t ${t.toFixed(3)}`);
        }
        for (const q of parts.posts) if (distToSegment(p, q.a, q.b) - q.r < BALL_R - 1e-3) bad.push(`${q.kind} run ${j} t ${t.toFixed(3)}`);
        for (const b of parts.boxes) {
          // 弾倉の出口の爪は、開いて自分の球を通す
          if (b.claw !== undefined && t < run.t0 + c.releaseTime + 0.2) continue;
          if (distToBox(b, p) < BALL_R - 1e-3) bad.push(`box run ${j} t ${t.toFixed(3)}`);
        }
        const ridden = seg.k === 'rail' ? c.rails.findIndex((r) => r.rail === seg.rail) : -1;
        for (const l of [...parts.rails, ...parts.tubes]) {
          const o = l.owner as { course?: number; rail?: number };
          if (o.course === c.index && o.rail === ridden) continue;
          if (o.course === c.index && o.rail !== undefined) {
            // レールの口・出口のすぐそば (飛び移る瞬間)
            const ends = c.rails[o.rail].rail.points;
            if (p.distanceTo(ends[0]) < 0.04 || p.distanceTo(ends[ends.length - 1]) < 0.04) continue;
          }
          const tube = parts.tubes.includes(l);
          for (let i = 1; i < l.pts.length; i++) {
            // 管は壁だけが障害物 (中を通るのは自由)。レールは線そのもの
            const d = tube ? distToTubeWall(p, l.pts[i - 1], l.pts[i], l.r) : distToSegment(p, l.pts[i - 1], l.pts[i]) - l.r;
            if (d < BALL_R - 1.5e-3) {
              bad.push(`line ${JSON.stringify(l.owner)} run ${j} t ${t.toFixed(3)}`);
              break;
            }
          }
        }
      }
    });
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('bounces each bass ball off its bar into the felt bowl, clear of the other bars and tubes', { timeout: SWEEP }, () => {
    const bad: string[] = [];
    const p = new Vector3();
    for (const track of ch.tracks) {
      for (const s of track.segs) {
        if (s.k !== 'fall' || s.v.lengthSq() === 0 || s.p.y > 1.2 || Math.hypot(s.p.x, s.p.z) > 0.8) continue;
        // 低音のバーから跳ねて漏斗に落ちるまで
        for (let t = s.t0 + 0.012; t < s.t1; t += 0.004) {
          ballPosition(ch, track, t, p);
          for (const b of parts.bars) if (distToBox(barBox(b), p) < BALL_R - 1e-3) bad.push(`bar ${b.midi} t ${t.toFixed(3)}`);
          for (const q of parts.posts) if (distToSegment(p, q.a, q.b) - q.r < BALL_R - 1e-3) bad.push(`${q.kind} t ${t.toFixed(3)}`);
          for (const l of parts.tubes) {
            for (let i = 1; i < l.pts.length; i++) {
              if (distToTubeWall(p, l.pts[i - 1], l.pts[i], l.r) < BALL_R - 1e-3) bad.push(`tube t ${t.toFixed(3)}`);
            }
          }
          // 漏斗の面より下に潜らない
          const r = Math.hypot(p.x, p.z);
          if (r > HOLE_R && r < BOWL_R) expect(p.y).toBeGreaterThan(bowlY(r) + BOWL_BALL_DY - 1e-6);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('never lets two balls overlap anywhere in the machine', { timeout: SWEEP }, () => {
    const p = new Vector3();
    let overlaps = 0;
    for (let t = START_TIME; t < ch.endTime; t += 0.01) {
      const grid = new Map<string, Vector3[]>();
      for (const track of ch.tracks) {
        if (!ballPosition(ch, track, t, p)) continue;
        const ix = Math.floor(p.x / 0.03);
        const iy = Math.floor(p.y / 0.03);
        const iz = Math.floor(p.z / 0.03);
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let c = -1; c <= 1; c++) {
              for (const o of grid.get(`${ix + a},${iy + b},${iz + c}`) ?? []) if (o.distanceTo(p) < 2 * BALL_R - 1e-3) overlaps++;
            }
        const k = `${ix},${iy},${iz}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k)!.push(p.clone());
      }
    }
    expect(overlaps).toBe(0);
  });

  it('drops balls into the pit beside the lift column, not through it', { timeout: SWEEP }, () => {
    const p = new Vector3();
    for (const track of ch.tracks) {
      for (const s of track.segs) {
        if (s.k !== 'fall' || s.p.y > 0.3) continue;
        for (let t = s.t0; t <= s.t1; t += 0.002) {
          ballPosition(ch, track, t, p);
          expect(Math.hypot(p.x, p.z)).toBeGreaterThan(LIFT_R + BALL_R);
        }
      }
    }
  });
});

describe('Rolling Minuet: closed circulation', () => {
  it('never runs out of balls: every magazine is ready at every release', () => {
    expect(ch.violations).toEqual([]);
  });

  it('keeps the same set of balls for the whole piece, each always somewhere', () => {
    const count = ch.tracks.length;
    for (const t of [START_TIME, 0, 30, 60, 90, ch.endTime]) {
      let n = 0;
      for (const track of ch.tracks) {
        const s = findSeg(track, t);
        expect(s.t0).toBeLessThanOrEqual(t + 1e-9);
        n++;
      }
      expect(n).toBe(count);
    }
  });

  it('raises balls only in the lift: everywhere else they fall, roll down or rest', { timeout: SWEEP }, () => {
    for (const track of ch.tracks) {
      for (const s of track.segs) {
        if (s.k === 'line') expect(s.d.y).toBeLessThan(0);
        if (s.k === 'rest') continue;
        if (s.k === 'rail') {
          // レールの上の最高点は、入口の高さ + 入口の速さで登れる高さを超えない
          const r = s.rail;
          const maxY = Math.max(...Array.from(r.points, (q) => q.y));
          expect(maxY).toBeLessThanOrEqual(r.points[0].y + (ROLL_ENERGY * r.v0 * r.v0) / (2 * G) + 1e-9);
        }
      }
    }
  });
});

describe('Rolling Minuet: the instrument', () => {
  it('sizes the bars by pitch: a free bar of length L sounds at f ∝ 1/L², so higher bars are shorter', () => {
    const ms = [...new Set(melody.map((n) => n.midi))].sort((a, b) => a - b);
    for (let i = 1; i < ms.length; i++) expect(melodyBarLength(ms[i])).toBeLessThan(melodyBarLength(ms[i - 1]));
    for (const m of ms) {
      const ratio = melodyBarLength(m) / melodyBarLength(ms[0]);
      expect(ratio).toBeCloseTo(Math.sqrt(midiToFrequency(ms[0]) / midiToFrequency(m)), 9);
    }
    for (let i = 1; i < BASS_MIDIS.length; i++) expect(bassBarLength(BASS_MIDIS[i])).toBeLessThan(bassBarLength(BASS_MIDIS[i - 1]));
    const bassNotes = new Set(notes.filter((n) => n.voice === VOICE_BASS).map((n) => n.midi));
    expect([...bassNotes].every((m) => (BASS_MIDIS as readonly number[]).includes(m))).toBe(true);
  });

  it('synthesizes bar tones deterministically without clipping', () => {
    for (const [m, bass] of [
      [62, false],
      [83, false],
      [43, true],
      [64, true],
    ] as const) {
      const a = synthesizeBar(m, bass, 24000);
      const b = synthesizeBar(m, bass, 24000);
      expect(a).toEqual(b);
      let peak = 0;
      for (const x of a) peak = Math.max(peak, Math.abs(x));
      expect(peak).toBeLessThan(0.9);
      expect(peak).toBeGreaterThan(0.05);
    }
  });
});

describe('Rolling Minuet: the camera follows the ball', () => {
  it('is a pure function of the music time, and keeps the ball in a phone frame when it strikes', { timeout: SWEEP }, () => {
    const rig = new CameraRig(layout, ch, START_TIME, ch.strikes[ch.strikes.length - 1].time);
    const aspect = 390 / 844;
    rig.update(12.3, aspect, false);
    const a = rig.camera.position.clone();
    rig.update(40, aspect, false);
    rig.update(12.3, aspect, false);
    expect(rig.camera.position.distanceTo(a)).toBeLessThan(1e-12);

    let inFrame = 0;
    let total = 0;
    layout.runs.forEach((run, j) => {
      for (const h of run.course.hits) {
        const t = run.t0 + h.time;
        rig.update(t, aspect, false);
        rig.camera.updateMatrixWorld();
        const ndc = pos(ch.runTracks[j], t).p.project(rig.camera);
        total++;
        if (Math.abs(ndc.x) < 0.95 && Math.abs(ndc.y) < 0.95 && ndc.z < 1) inFrame++;
      }
    });
    expect(inFrame / total).toBeGreaterThan(0.97);
    void MAG_R;
  });
});
