import { Vector3 } from 'three';
import { midiToFrequency, type NoteEvent } from '../../core/timeline/types';
import { buildCourse, type Course, type Hit, type Plan, type Seg } from './course';
import { BALL_R, G, freeBarLength } from './physics';
import { Rail, bezierPoints } from './rail';
import { SECONDS_PER_UNIT, SECTIONS, UNITS_PER_BAR, VOICE_BASS, VOICE_MELODY } from './score';

/**
 * 装置の配置 (単位 m。原点は床の中心、+y が上)。
 *
 *   ・中心: 回収の漏斗 (床から 0.2〜0.5 m のすり鉢)、その中心から上へ伸びるねじのリフト
 *   ・漏斗の上: 低音の 13 本のバー (放射状) と、その上の落下管
 *   ・まわり: 旋律のコース。4 小節 (1 フレーズ) ごとに 1 本、上下 2 段 × 4 区画:
 *       上の段 (前半 A の 4 フレーズ) と、45° ずらした下の段 (後半 B の 4 フレーズ)。
 *     反復では同じコースをもう 1 個の鉄球が走る
 *   ・頂上: リフトから出た球が転がる分配レール。外の輪で旋律の弾倉 8 本、内の輪で低音の管 13 本の口の
 *     上を通り、空きのある口に落ちる。どこにも入らなかった球は溢れ管から漏斗へ戻る
 */

/* ---------------- 旋律のコース ---------------- */

/** 1 フレーズ = 4 小節 */
export const PHRASE_BARS = 4;
export const PHRASE_SECONDS = PHRASE_BARS * UNITS_PER_BAR * SECONDS_PER_UNIT;
export const PHRASES_PER_SECTION = 4;
/** 弾倉 (と門) の中心からの距離 */
export const MAG_R = 0.85;
/** 段の高さ (コースの 1 音目の音板の高さ) */
export const TIER_Y = { A: 2.95, B: 1.6 } as const;
/** コースが区画の中心から +x 側へはみ出してよい幅 (隣の区画と重ならないため) */
export const SAME_SIDE_LIMIT = 0.5;
/** 区画の方角。下の段は 45° ずらす */
export const BAY_ANGLE = { A: 0, B: Math.PI / 4 } as const;
/** 区画ごとの回収樋の仕掛け。付点 2 分音符で終わるフレーズ (余韻の間に仕掛けを見せられる) だけに付ける */
export const EXIT_KIND: Record<'A' | 'B', Plan['exit'][]> = {
  A: ['chute', 'loop', 'chute', 'helix'],
  B: ['chute', 'helix', 'chute', 'loop'],
};

/* ---------------- 回収の漏斗 ---------------- */

/** 漏斗の中心の穴 (リフトの柱のまわり) と縁 */
export const HOLE_R = 0.2;
export const BOWL_R = 1.02;
export const BOWL_Y0 = 0.2;
export const BOWL_SLOPE = 0.34;
/** 漏斗の面から球の中心までの高さ */
export const BOWL_BALL_DY = BALL_R * Math.sqrt(1 + BOWL_SLOPE * BOWL_SLOPE);
/** 漏斗の面を中心へ転がる向きの成分 (水平・下向き) */
export const BOWL_DIR = { inward: 1 / Math.sqrt(1 + BOWL_SLOPE * BOWL_SLOPE), down: BOWL_SLOPE / Math.sqrt(1 + BOWL_SLOPE * BOWL_SLOPE) };
/** 転がる球の加速度: (5/7) g sinθ */
export const BOWL_ACCEL = (5 / 7) * G * BOWL_DIR.down;
/** 旋律の回収樋が漏斗に入る半径 */
export const CHUTE_END_R = 0.95;

export function bowlY(r: number): number {
  return BOWL_Y0 + (Math.max(r, HOLE_R) - HOLE_R) * BOWL_SLOPE;
}

/** 方角 a・半径 r の漏斗の面に載った球の中心 */
export function onBowl(a: number, r: number): Vector3 {
  return new Vector3(Math.cos(a) * r, bowlY(r) + BOWL_BALL_DY, Math.sin(a) * r);
}

/* ---------------- 低音 ---------------- */

export const BASS_MIDIS = [43, 45, 47, 50, 52, 54, 55, 57, 59, 60, 61, 62, 64] as const;
/** 低音のバーの中心の半径と高さ (上面) */
export const BASS_R = 0.55;
export const BASS_BAR_Y = 0.8;
/** 落下管の下の門から、バーの上面に当たるまでの落下の高さ */
export const BASS_DROP = 0.3;
export const BASS_DROP_TIME = Math.sqrt((2 * BASS_DROP) / G);
/** バーの傾き: 球を外へ跳ねさせる (法線の外向きの成分) */
export const BASS_TILT = 0.15;
/** 鋼球と低音バーの反発係数 */
export const E_BASS = 0.85;
/**
 * 低音のバーの方角 (度)。旋律の回収樋は 45° おきの方角から漏斗に入るので、低音の球が漏斗を転がる
 * 道筋 (バーの方角の半径線) がそれと重ならないよう、45° の区画ごとに 1〜2 本ずつ、区画の境から 15° 以上
 * 離して並べる。低い音から順に時計回り
 */
export const BASS_ANGLES_DEG = [15, 30, 67.5, 105, 120, 150, 165, 202.5, 240, 255, 285, 300, 330] as const;

export function bassIndex(midi: number): number {
  const i = (BASS_MIDIS as readonly number[]).indexOf(midi);
  if (i < 0) throw new Error(`No bass bar for ${midi}`);
  return i;
}

export function bassAngle(midi: number): number {
  return (BASS_ANGLES_DEG[bassIndex(midi)] * Math.PI) / 180;
}

/** 低音のバーの長さ: 両端自由の棒 (C4 で 0.24 m) */
export function bassBarLength(midi: number): number {
  return freeBarLength(midiToFrequency(midi), 0.24);
}

/** 旋律の音板の長さ (C4 で 0.2 m) */
export function melodyBarLength(midi: number): number {
  return freeBarLength(midiToFrequency(midi), 0.2);
}

/** 低音のバーの上面の法線 (外へ少し傾く) */
export function bassNormal(midi: number): Vector3 {
  const a = bassAngle(midi);
  return new Vector3(Math.cos(a) * BASS_TILT, 1, Math.sin(a) * BASS_TILT).normalize();
}

/** 低音の球がバーに当たる点 (球の中心) */
export function bassContact(midi: number): Vector3 {
  const a = bassAngle(midi);
  const n = bassNormal(midi);
  return new Vector3(Math.cos(a) * BASS_R, BASS_BAR_Y, Math.sin(a) * BASS_R).addScaledVector(n, BALL_R);
}

/** 低音の落下管の門 (一番下の球の中心) */
export function bassGate(midi: number): Vector3 {
  return bassContact(midi).add(new Vector3(0, BASS_DROP, 0));
}

/* ---------------- リフトと分配 ---------------- */

/** リフト: 中心の柱の中のねじ。1 回転で 1 段 (球 1 個) 上がる */
export const LIFT_R = 0.1;
export const LIFT_BOTTOM_Y = 0.08;
export const LIFT_TOP_Y = 4.55;
export const LIFT_PITCH = 0.05;
/** 1 秒あたりの回転数 (全速) */
export const LIFT_RATE = 3;
export const LIFT_SPAN = Math.round((LIFT_TOP_Y - LIFT_BOTTOM_Y) / LIFT_PITCH);
/** 球が柱の中を上がる位置 (柱の軸からのずれ)。分配レールの出口の方角 */
export const LIFT_LANE_R = 0.05;
export const LIFT_EXIT_ANGLE = -Math.PI / 8;
/** 分配レールの高さ: 外の輪 (弾倉) の始まりと、内の輪 (低音) の終わり */
export const DIST_TOP_Y = LIFT_TOP_Y - 0.06;
export const DIST_OUTER_DROP = 0.12;
export const DIST_INNER_DROP = 0.1;
/** 分配レールの口の上で、弾倉の一番上の球から口までの余裕 */
export const MAG_K_MELODY = 3;
export const MAG_K_BASS = 6;
/** 溢れ管の方角 (内の輪の終わり。最後の低音の管と、0° の回収樋の間) */
export const OVERFLOW_ANGLE = (350 * Math.PI) / 180;

export interface Station {
  /** 'bass' は低音の管、'melody' は旋律のコースの弾倉 */
  kind: 'bass' | 'melody';
  /** 低音: MIDI 番号、旋律: コースの番号 */
  key: number;
  /** 門 (一番下の球の中心) */
  gate: Vector3;
  /** 弾倉に入る球の数 */
  capacity: number;
  /** 分配レールの上の口の、レールの点の番号 */
  inlet: number;
}

/* ---------------- 組み立て ---------------- */

export interface PlacedCourse {
  /** 0..7 (A0..A3, B0..B3) */
  index: number;
  section: 'A' | 'B';
  phrase: number;
  /** 区画の向き: 外向き (e_r) と横向き (e_t) */
  er: Vector3;
  et: Vector3;
  tierY: number;
  /** 世界座標に直したコース (時刻はフレーズの 1 音目 = 0) */
  hits: Hit[];
  segs: Seg[];
  rails: Course['rails'];
  gate: Vector3;
  releaseTime: number;
  endTime: number;
  gimmickEndTime: number;
  exit: Plan['exit'];
  /** コースを支える台の高さ */
  deckY: number;
}

export interface Run {
  /** 演奏順のフレーズ番号 0..15 */
  phrase: number;
  course: PlacedCourse;
  /** 1 音目の時刻 */
  t0: number;
  notes: NoteEvent[];
}

export interface Layout {
  courses: PlacedCourse[];
  runs: Run[];
  stations: Station[];
  /** 分配レール (リフトの頂上から溢れ管の上まで) */
  dist: Rail;
  /** 分配レールの終わりから溢れ管を落ちて漏斗に載るまで */
  overflowTop: Vector3;
}

function toWorld(p: Vector3, er: Vector3, et: Vector3, tierY: number): Vector3 {
  return new Vector3().addScaledVector(et, p.x).addScaledVector(er, MAG_R + p.z).add(new Vector3(0, tierY + p.y, 0));
}

function dirToWorld(v: Vector3, er: Vector3, et: Vector3): Vector3 {
  return new Vector3().addScaledVector(et, v.x).addScaledVector(er, v.z).add(new Vector3(0, v.y, 0));
}

function toLocal(w: Vector3, er: Vector3, et: Vector3, tierY: number): Vector3 {
  return new Vector3(w.dot(et), w.y - tierY, w.x * er.x + w.z * er.z - MAG_R);
}

function dirToLocal(v: Vector3, er: Vector3, et: Vector3): Vector3 {
  return new Vector3(v.dot(et), v.y, v.x * er.x + v.z * er.z);
}

function placeCourse(index: number, notes: NoteEvent[]): PlacedCourse {
  const section = index < 4 ? 'A' : 'B';
  const phrase = index % 4;
  const angle = BAY_ANGLE[section] + (phrase * Math.PI) / 2;
  const er = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  const tierY = TIER_Y[section];
  const exit = EXIT_KIND[section][phrase];
  // 回収樋の終わり: 区画の方角の漏斗の縁で、漏斗の面に沿って中心へ向かう
  const endW = onBowl(angle, CHUTE_END_R);
  const endDirW = new Vector3(-er.x * BOWL_DIR.inward, -BOWL_DIR.down, -er.z * BOWL_DIR.inward);
  // 横向き e_t。どのコースも区画の中で同じ側 (コースの座標の −x) へ伸びるように、必要なら鏡に映す
  // (隣の区画のコースと平面図で重ならないため。重力は鉛直なので、鏡に映しても同じ運動が成り立つ)
  let et = new Vector3(Math.sin(angle), 0, -Math.cos(angle));
  let c: Course | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const plan: Plan = {
      exit,
      exitEnd: toLocal(endW, er, et, tierY),
      exitDir: dirToLocal(endDirW, er, et),
      exitDropY: 1.05 - tierY,
    };
    c = buildCourse(notes, plan);
    const maxX = Math.max(...c.hits.map((h) => h.pos.x), ...c.rails.slice(0, -1).flatMap((r) => r.rail.points.map((p) => p.x)));
    if (attempt === 1 || maxX <= SAME_SIDE_LIMIT) break;
    et = et.clone().negate();
  }
  if (!c) throw new Error('unreachable');
  const P = (p: Vector3) => toWorld(p, er, et, tierY);
  const D = (v: Vector3) => dirToWorld(v, er, et);
  const hits: Hit[] = c.hits.map((h) => ({ ...h, pos: P(h.pos), normal: D(h.normal), axis: D(h.axis), vIn: D(h.vIn), vOut: D(h.vOut) }));
  const railMap = new Map<Rail, Rail>();
  const mapRail = (r: Rail) => {
    let m = railMap.get(r);
    if (!m) {
      m = new Rail(r.points.map(P), r.v0);
      railMap.set(r, m);
    }
    return m;
  };
  const segs: Seg[] = c.segs.map((s) => (s.kind === 'rail' ? { ...s, rail: mapRail(s.rail) } : { ...s, p0: P(s.p0), v0: D(s.v0) }));
  const rails = c.rails.map((r) => ({ rail: mapRail(r.rail), style: r.style }));
  // 台: 最も低い音板・レールより少し下
  let minY = Math.min(...hits.map((h) => h.pos.y));
  for (const r of rails.slice(0, -1)) for (const p of r.rail.points) minY = Math.min(minY, p.y);
  return {
    index,
    section,
    phrase,
    er,
    et,
    tierY,
    hits,
    segs,
    rails,
    gate: P(c.gate),
    releaseTime: c.releaseTime,
    endTime: c.endTime,
    gimmickEndTime: c.gimmickEndTime,
    exit,
    deckY: minY - BALL_R - 0.07,
  };
}

/** 分配レール: リフトの頂上 → 外の輪 (弾倉の口) → 内の輪 (低音の管の口) → 溢れ管 */
function buildDistribution(stationAngles: { outer: number[]; inner: number[] }): { points: Vector3[]; outerIdx: number[]; innerIdx: number[] } {
  const pts: Vector3[] = [];
  const a0 = LIFT_EXIT_ANGLE;
  const outerStart = a0 + 0.35;
  const start = new Vector3(Math.cos(a0) * LIFT_LANE_R, LIFT_TOP_Y, Math.sin(a0) * LIFT_LANE_R);
  const p1 = new Vector3(Math.cos(outerStart) * MAG_R, DIST_TOP_Y, Math.sin(outerStart) * MAG_R);
  pts.push(
    ...bezierPoints(
      start,
      new Vector3(Math.cos(a0) * 0.45, LIFT_TOP_Y - 0.01, Math.sin(a0) * 0.45),
      p1.clone().add(new Vector3(Math.sin(outerStart) * 0.3, 0.01, -Math.cos(outerStart) * 0.3)),
      p1,
      60,
    ),
  );
  // 外の輪: 時計回り (角度が増える向き) に 1 周弱
  const ring = (r: number, aFrom: number, span: number, y0: number, drop: number, n: number) => {
    for (let i = 1; i <= n; i++) {
      const a = aFrom + (span * i) / n;
      pts.push(new Vector3(Math.cos(a) * r, y0 - (drop * i) / n, Math.sin(a) * r));
    }
  };
  const outerSpan = 2 * Math.PI - 0.5;
  const nOuter = Math.ceil((outerSpan * MAG_R) / 0.01);
  const outerBase = pts.length - 1;
  ring(MAG_R, outerStart, outerSpan, DIST_TOP_Y, DIST_OUTER_DROP, nOuter);
  const outerEnd = outerStart + outerSpan;
  // 内の輪へ移る
  const q0 = pts[pts.length - 1].clone();
  const innerStart = outerEnd + 0.45;
  const yIn = DIST_TOP_Y - DIST_OUTER_DROP - 0.03;
  const q1 = new Vector3(Math.cos(innerStart) * BASS_R, yIn, Math.sin(innerStart) * BASS_R);
  const tan0 = new Vector3(-Math.sin(outerEnd), 0, Math.cos(outerEnd));
  const tan1 = new Vector3(-Math.sin(innerStart), 0, Math.cos(innerStart));
  pts.push(...bezierPoints(q0, q0.clone().addScaledVector(tan0, 0.15), q1.clone().addScaledVector(tan1, -0.15), q1, 40).slice(1));
  const innerBase = pts.length - 1;
  // 内の輪: 溢れ管の方角まで
  let innerSpan = OVERFLOW_ANGLE - innerStart;
  while (innerSpan < 0.5) innerSpan += 2 * Math.PI;
  const nInner = Math.ceil((innerSpan * BASS_R) / 0.01);
  ring(BASS_R, innerStart, innerSpan, yIn, DIST_INNER_DROP, nInner);
  // 口: 管の真上に最も近いレールの点
  const idxOn = (angles: number[], base: number, r: number, n: number) =>
    angles.map((a) => {
      let best = base;
      for (let i = base; i <= base + n; i++) {
        if (Math.hypot(pts[i].x - Math.cos(a) * r, pts[i].z - Math.sin(a) * r) < Math.hypot(pts[best].x - Math.cos(a) * r, pts[best].z - Math.sin(a) * r)) best = i;
      }
      return best;
    });
  return {
    points: pts,
    outerIdx: idxOn(stationAngles.outer, outerBase, MAG_R, nOuter),
    innerIdx: idxOn(stationAngles.inner, innerBase, BASS_R, nInner),
  };
}

export function buildLayout(notes: readonly NoteEvent[]): Layout {
  const melody = notes.filter((n) => n.voice === VOICE_MELODY);
  const runs: Run[] = [];
  const courses: PlacedCourse[] = [];
  const sectionSeconds = PHRASES_PER_SECTION * PHRASE_SECONDS;
  SECTIONS.forEach((sec, k) => {
    for (let p = 0; p < PHRASES_PER_SECTION; p++) {
      const t0 = k * sectionSeconds + p * PHRASE_SECONDS;
      const ns = melody.filter((n) => n.time >= t0 - 1e-6 && n.time < t0 + PHRASE_SECONDS - 1e-6);
      const index = (sec === 'A' ? 0 : 4) + p;
      if (!courses[index]) courses[index] = placeCourse(index, ns);
      runs.push({ phrase: k * PHRASES_PER_SECTION + p, course: courses[index], t0: ns[0].time, notes: ns });
    }
  });

  const melodyAngles = courses.map((c) => Math.atan2(c.gate.z, c.gate.x));
  const bassAngles = BASS_MIDIS.map((m) => bassAngle(m));
  const d = buildDistribution({ outer: melodyAngles, inner: bassAngles });
  const dist = new Rail(d.points, 0.25);
  const stations: Station[] = [
    ...courses.map((c, i) => ({ kind: 'melody' as const, key: c.index, gate: c.gate, capacity: MAG_K_MELODY, inlet: d.outerIdx[i] })),
    ...BASS_MIDIS.map((m, i) => ({ kind: 'bass' as const, key: m, gate: bassGate(m), capacity: MAG_K_BASS, inlet: d.innerIdx[i] })),
  ];
  const overflowTop = d.points[d.points.length - 1].clone();
  void VOICE_BASS;
  return { courses, runs, stations, dist, overflowTop };
}
