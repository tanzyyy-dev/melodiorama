import { Vector3 } from 'three';
import {
  BASS_BAR_Y,
  BASS_MIDIS,
  BASS_R,
  BOWL_R,
  LIFT_R,
  LIFT_TOP_Y,
  MAG_R,
  bassAngle,
  bassBarLength,
  bassNormal,
  bowlY,
  melodyBarLength,
  type Layout,
  type PlacedCourse,
} from './layout';
import { BALL_R } from './physics';
import { supportDirections, twinRailLines } from './scene/geometry';

/**
 * 装置の動かない部品の形 (描画と、貫通の検査の両方に使う)。three.js のメッシュは作らない。
 */

export const RAIL_R = 0.0022;
export const TUBE_R = BALL_R + 0.0045;
export const POST_R = 0.0035;
export const MELODY_BAR = { width: 0.026, thick: 0.009 };
export const BASS_BAR = { width: 0.04, thick: 0.014 };
/** 骨組みの柱の方角 (低音の球の通り道・回収樋の終わりを避ける) */
export const PILLAR_ANGLES = [22.5, 112.5, 187.5, 292.5].map((d) => (d * Math.PI) / 180);
export const PILLAR_R = 0.7;
export const CROWN_Y = LIFT_TOP_Y + 0.12;
export const PLANK_THICK = 0.018;
export const BEAM = { width: 0.03, height: 0.04 };
export const LEG_R = 0.012;

export interface Bar {
  kind: 'melody' | 'bass';
  /** 旋律: コースの番号、低音: -1 */
  course: number;
  /** 旋律: コースの中の音板の番号、低音: MIDI 番号 */
  index: number;
  midi: number;
  center: Vector3;
  axis: Vector3;
  normal: Vector3;
  length: number;
  width: number;
  thick: number;
}

/** 端が半球の円柱 (支柱・脚・柱) */
export interface Capsule {
  a: Vector3;
  b: Vector3;
  r: number;
  kind: 'barPost' | 'support' | 'leg' | 'pillar';
}

/** 直方体 (台の板・桁・腕): 中心、3 本の軸 (単位ベクトル)、半分の寸法 */
export interface Box {
  center: Vector3;
  axes: [Vector3, Vector3, Vector3];
  half: [number, number, number];
  /** 弾倉の出口の爪 (開いて球を通す) */
  claw?: number;
}

/** 折れ線に沿った管・レール */
export interface Line {
  pts: Vector3[];
  r: number;
  /** どの部品か: 球がその上・中を通るものは検査で除く */
  owner: { course: number; rail: number } | { dist: true } | { station: number } | { overflow: true };
}

export interface Parts {
  bars: Bar[];
  posts: Capsule[];
  boxes: Box[];
  rails: Line[];
  tubes: Line[];
  /** 管に付けた補強の輪 (描画だけ) の位置と向き */
  rings: { p: Vector3; tangent: Vector3 }[];
}

/** コースの座標 (x: 横, z: 外向き) へ */
export function localXZ(c: PlacedCourse, p: Vector3): [number, number] {
  return [p.dot(c.et), p.x * c.er.x + p.z * c.er.z - MAG_R];
}

export function courseWorld(c: PlacedCourse, x: number, y: number, z: number): Vector3 {
  return new Vector3().addScaledVector(c.et, x).addScaledVector(c.er, MAG_R + z).setY(y);
}

/** 音板の台の範囲 (コースの座標) */
export function deckRect(c: PlacedCourse): { x0: number; x1: number; z0: number; z1: number } {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  const take = (p: Vector3) => {
    const [x, z] = localXZ(c, p);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  };
  for (const h of c.hits) take(h.pos);
  for (const r of c.rails.slice(0, -1)) for (const p of r.rail.points) take(p);
  return { x0: x0 - 0.12, x1: x1 + 0.12, z0: -0.15, z1: z1 + 0.13 };
}

/** 台の板: 音板の列ごとに 1 枚 (コースの座標の z の範囲)。列の間はすき間 (下の段が見える) */
export function deckPlanks(c: PlacedCourse): { z0: number; z1: number }[] {
  const zs = c.hits.map((h) => localXZ(c, h.pos)[1]).sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const z of zs) {
    const g = groups[groups.length - 1];
    if (g && z - g[g.length - 1] < 0.09) g.push(z);
    else groups.push([z]);
  }
  const out: { z0: number; z1: number }[] = [];
  for (const g of groups) {
    const p = { z0: g[0] - 0.085, z1: g[g.length - 1] + 0.085 };
    const q = out[out.length - 1];
    if (q && p.z0 <= q.z1 + 0.02) q.z1 = Math.max(q.z1, p.z1);
    else out.push(p);
  }
  return out;
}

function courseBox(c: PlacedCourse, x: number, y: number, z: number, hx: number, hy: number, hz: number): Box {
  return { center: courseWorld(c, x, y, z), axes: [c.et.clone(), new Vector3(0, 1, 0), c.er.clone()], half: [hx, hy, hz] };
}

export function buildParts(layout: Layout): Parts {
  const bars: Bar[] = [];
  const posts: Capsule[] = [];
  const boxes: Box[] = [];
  const rails: Line[] = [];
  const tubes: Line[] = [];
  const rings: Parts['rings'] = [];

  // ---- 音板と、節の下の支柱 ----
  for (const c of layout.courses) {
    c.hits.forEach((h, i) => {
      const L = melodyBarLength(h.midi);
      const center = h.pos.clone().addScaledVector(h.normal, -(BALL_R + MELODY_BAR.thick / 2));
      bars.push({ kind: 'melody', course: c.index, index: i, midi: h.midi, center, axis: h.axis.clone(), normal: h.normal.clone(), length: L, ...MELODY_BAR });
      // 節 (両端から 0.224 L)
      for (const sgn of [-1, 1]) {
        const top = center.clone().addScaledVector(h.axis, sgn * (0.5 - 0.224) * L).addScaledVector(h.normal, -MELODY_BAR.thick / 2);
        posts.push({ a: top, b: new Vector3(top.x, c.deckY, top.z), r: POST_R, kind: 'barPost' });
      }
    });
  }
  for (const midi of BASS_MIDIS) {
    const a = bassAngle(midi);
    const n = bassNormal(midi);
    const radial = new Vector3(Math.cos(a), 0, Math.sin(a));
    const axis = radial.clone().addScaledVector(n, -radial.dot(n)).normalize();
    const center = new Vector3(Math.cos(a) * BASS_R, BASS_BAR_Y, Math.sin(a) * BASS_R).addScaledVector(n, -BASS_BAR.thick / 2);
    const L = bassBarLength(midi);
    bars.push({ kind: 'bass', course: -1, index: midi, midi, center, axis, normal: n, length: L, ...BASS_BAR });
    for (const sgn of [-1, 1]) {
      const top = center.clone().addScaledVector(axis, sgn * (0.5 - 0.224) * L).addScaledVector(n, -BASS_BAR.thick / 2);
      posts.push({ a: top, b: new Vector3(top.x, bowlY(Math.hypot(top.x, top.z)), top.z), r: POST_R, kind: 'barPost' });
    }
  }

  // ---- 台: 両側の桁と、列ごとの板。外側の脚 ----
  for (const c of layout.courses) {
    const r = deckRect(c);
    for (const pl of deckPlanks(c)) {
      boxes.push(courseBox(c, (r.x0 + r.x1) / 2, c.deckY - PLANK_THICK / 2, (pl.z0 + pl.z1) / 2, (r.x1 - r.x0) / 2, PLANK_THICK / 2, (pl.z1 - pl.z0) / 2));
    }
    for (const x of [r.x0 + 0.02, r.x1 - 0.02]) {
      boxes.push(courseBox(c, x, c.deckY - PLANK_THICK - BEAM.height / 2, (r.z0 + r.z1) / 2, BEAM.width / 2, BEAM.height / 2, (r.z1 - r.z0) / 2));
      const foot = courseWorld(c, x, c.deckY - PLANK_THICK - BEAM.height, r.z1 - 0.03);
      posts.push({ a: foot, b: new Vector3(foot.x, 0, foot.z), r: LEG_R, kind: 'leg' });
    }
  }

  // ---- 球の通り道 (支柱がふさがないように調べる) ----
  const CELL = 0.05;
  const swept = new Map<string, Vector3[]>();
  const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  const tmp = new Vector3();
  for (const c of layout.courses) {
    for (const sg of c.segs) {
      for (let t = sg.t0; t <= sg.t1; t += 0.003) {
        if (sg.kind === 'rail') sg.rail.positionAt(t - sg.t0, tmp);
        else tmp.set(sg.p0.x + sg.v0.x * (t - sg.t0), sg.p0.y + sg.v0.y * (t - sg.t0) - 4.905 * (t - sg.t0) ** 2, sg.p0.z + sg.v0.z * (t - sg.t0));
        const k = key(tmp.x, tmp.z);
        if (!swept.has(k)) swept.set(k, []);
        swept.get(k)!.push(tmp.clone());
      }
    }
  }
  /** 鉛直の支柱 (x, z, y0..y1, 半径 r) が球の通り道から離れているか */
  const clear = (x: number, z: number, y0: number, y1: number, r: number) => {
    const reach = r + BALL_R + 0.004;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = swept.get(key(x + i * CELL, z + j * CELL));
        if (!list) continue;
        for (const q of list) if (q.y > y0 - BALL_R && q.y < y1 && Math.hypot(q.x - x, q.z - z) < reach) return false;
      }
    return true;
  };

  // ---- レールとガラス管、その支柱 ----
  let pendingArm: Box | null = null;
  const addPath = (pts: Vector3[], speeds: ArrayLike<number>, style: 'rails' | 'tube', owner: Line['owner'], floorAt: (p: Vector3) => number) => {
    const sup = supportDirections(pts, speeds);
    if (style === 'rails') {
      const [l, r] = twinRailLines(pts, sup, BALL_R, RAIL_R);
      rails.push({ pts: l, r: RAIL_R, owner }, { pts: r, r: RAIL_R, owner });
    } else {
      tubes.push({ pts, r: TUBE_R, owner });
    }
    // 支柱: 一定の間隔で、レールの下から床 (または台) まで
    let acc = 0.2;
    for (let i = 1; i < pts.length; i++) {
      acc += pts[i].distanceTo(pts[i - 1]);
      if (acc < 0.32) continue;
      acc = 0;
      const below = pts[i].clone().addScaledVector(sup[i], -(style === 'rails' ? BALL_R + 0.006 : TUBE_R + 0.002));
      pendingArm = null;
      const f = floorAt(below);
      if (below.y - f > 0.02 && clear(below.x, below.z, f, below.y - 0.02, POST_R * 0.8)) {
        posts.push({ a: below, b: new Vector3(below.x, f, below.z), r: POST_R * 0.8, kind: 'support' });
        if (pendingArm) boxes.push(pendingArm);
      }
      if (style === 'tube') rings.push({ p: pts[i].clone(), tangent: pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[i - 1]).normalize() });
    }
  };
  for (const c of layout.courses) {
    const rect = deckRect(c);
    const planks = deckPlanks(c);
    const floorAt = (isExit: boolean) => (p: Vector3) => {
      const [x, z] = localXZ(c, p);
      const inside = x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1 && p.y > c.deckY;
      if (inside) {
        if (!planks.some((pl) => z >= pl.z0 && z <= pl.z1)) {
          // 板のない所: 支柱の足から近いほうの桁へ腕を渡す
          const xb = x - rect.x0 < rect.x1 - x ? rect.x0 + 0.02 : rect.x1 - 0.02;
          pendingArm = courseBox(c, (x + xb) / 2, c.deckY - PLANK_THICK - 0.006, z, Math.abs(xb - x) / 2 + 0.005, 0.006, 0.008);
          return c.deckY - PLANK_THICK;
        }
        return c.deckY;
      }
      return isExit && Math.hypot(p.x, p.z) > BOWL_R + 0.05 ? 0 : p.y;
    };
    c.rails.forEach((r, k) => {
      const isExit = k === c.rails.length - 1;
      addPath(r.rail.points, r.rail.speed, r.style, { course: c.index, rail: k }, floorAt(isExit));
    });
  }
  const dist = layout.dist;
  addPath(dist.points, dist.speed, 'rails', { dist: true }, (p) => p.y);

  // ---- 弾倉と落下管 (ガラス)、出口の爪 ----
  layout.stations.forEach((st, i) => {
    const top = dist.points[st.inlet];
    const bottomY = st.gate.y - BALL_R - 0.004;
    tubes.push({ pts: [new Vector3(st.gate.x, bottomY, st.gate.z), new Vector3(st.gate.x, top.y - BALL_R - 0.004, st.gate.z)], r: TUBE_R, owner: { station: i } });
    boxes.push({ center: new Vector3(st.gate.x, bottomY - 0.004, st.gate.z), axes: [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)], half: [0.015, 0.006, 0.015], claw: i });
  });
  // 溢れ管
  {
    const p = layout.overflowTop;
    const yb = bowlY(Math.hypot(p.x, p.z)) + 0.06;
    tubes.push({ pts: [new Vector3(p.x, yb, p.z), new Vector3(p.x, p.y - BALL_R, p.z)], r: TUBE_R, owner: { overflow: true } });
  }

  // ---- 骨組みの柱 ----
  for (const a of PILLAR_ANGLES) {
    const x = Math.cos(a) * PILLAR_R;
    const z = Math.sin(a) * PILLAR_R;
    posts.push({ a: new Vector3(x, bowlY(PILLAR_R), z), b: new Vector3(x, CROWN_Y, z), r: 0.018, kind: 'pillar' });
  }
  void LIFT_R;
  return { bars, posts, boxes, rails, tubes, rings };
}

/* ---------------- 距離 ---------------- */

export function distToBox(b: { center: Vector3; axes: Vector3[]; half: number[] }, p: Vector3): number {
  const dx = p.x - b.center.x;
  const dy = p.y - b.center.y;
  const dz = p.z - b.center.z;
  let q = 0;
  for (let k = 0; k < 3; k++) {
    const ax = b.axes[k];
    const e = Math.max(0, Math.abs(dx * ax.x + dy * ax.y + dz * ax.z) - b.half[k]);
    q += e * e;
  }
  return Math.sqrt(q);
}

export function barBox(b: Bar): { center: Vector3; axes: Vector3[]; half: number[] } {
  return { center: b.center, axes: [b.axis, b.normal, new Vector3().crossVectors(b.axis, b.normal)], half: [b.length / 2, b.thick / 2, b.width / 2] };
}

export function distToSegment(p: Vector3, a: Vector3, b: Vector3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let u = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(p.x - a.x - abx * u, p.y - a.y - aby * u, p.z - a.z - abz * u);
}

/** 管の壁 (半径 r の円筒面。両端は開いている) までの距離 */
export function distToTubeWall(p: Vector3, a: Vector3, b: Vector3, r: number): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const len = Math.hypot(abx, aby, abz);
  const ux = abx / len;
  const uy = aby / len;
  const uz = abz / len;
  const s = (p.x - a.x) * ux + (p.y - a.y) * uy + (p.z - a.z) * uz;
  const rx = p.x - a.x - ux * s;
  const ry = p.y - a.y - uy * s;
  const rz = p.z - a.z - uz * s;
  const radial = Math.hypot(rx, ry, rz);
  const out = s < 0 ? -s : s > len ? s - len : 0;
  return Math.hypot(radial - r, out);
}
