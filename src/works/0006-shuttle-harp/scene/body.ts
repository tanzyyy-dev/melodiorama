import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { LOWEST_MIDI, STRING_COUNT, boardY, stringLength, stringX } from '../harp';
import { tubeAlong } from './geometry';
import type { Materials } from './materials';

/** 胴 (共鳴箱) の範囲と寸法 */
export const BOX_X0 = -0.07;
export const BOX_X1 = 1.29;
export function boxDepth(x: number): number {
  return 0.13 - 0.08 * ((x - BOX_X0) / (BOX_X1 - BOX_X0));
}
export function boxHalfWidth(x: number): number {
  return 0.085 - 0.04 * ((x - BOX_X0) / (BOX_X1 - BOX_X0));
}
/** 台座 */
export const BASE = { x0: -0.36, x1: 0.4, y0: 0.025, y1: 0.16, z: 0.2 } as const;
/** 柱 */
export const PILLAR_X = -0.13;
/** 台座の前面の窓 */
export const WINDOW = { x0: -0.3, x1: 0.33, y0: 0.045, y1: 0.14 } as const;

/** 上面が斜めの線 top(x) に沿う、断面が長方形の細長い箱 */
function loftBox(x0: number, x1: number, n: number, top: (x: number) => number, depth: (x: number) => number, halfW: (x: number) => number): BufferGeometry {
  const quads: Vector3[][] = [];
  const P = (x: number, dy: number, z: number) => new Vector3(x, top(x) - dy, z);
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const [wa, wb, da, db] = [halfW(a), halfW(b), depth(a), depth(b)];
    quads.push([P(a, 0, wa), P(b, 0, wb), P(b, 0, -wb), P(a, 0, -wa)]); // 上
    quads.push([P(a, da, -wa), P(b, db, -wb), P(b, db, wb), P(a, da, wa)]); // 下
    quads.push([P(a, da, wa), P(b, db, wb), P(b, 0, wb), P(a, 0, wa)]); // 手前
    quads.push([P(a, 0, -wa), P(b, 0, -wb), P(b, db, -wb), P(a, da, -wa)]); // 奥
  }
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    const w = halfW(x);
    const d = depth(x);
    const q = [P(x, 0, w), P(x, 0, -w), P(x, d, -w), P(x, d, w)];
    quads.push(s > 0 ? q : q.reverse());
  }
  const pos = new Float32Array(quads.length * 6 * 3);
  let o = 0;
  for (const q of quads) {
    for (const v of [q[0], q[1], q[2], q[0], q[2], q[3]]) {
      pos[o++] = v.x;
      pos[o++] = v.y;
      pos[o++] = v.z;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** 弦の上端 (ネックの下面) */
export function stringTop(i: number): Vector3 {
  const m = i + LOWEST_MIDI;
  const x = stringX(m);
  return new Vector3(x, boardY(x) + stringLength(m), 0);
}

export const NECK_R = 0.024;

/** ネックの中心線: 柱の頭から弦の上端の少し上を通り、高音側で胴の端へ下りる */
export function neckCurve(): CatmullRomCurve3 {
  const pts: Vector3[] = [new Vector3(PILLAR_X, stringTop(0).y + 0.075, 0), new Vector3(PILLAR_X + 0.06, stringTop(0).y + 0.045, 0)];
  for (let i = 0; i < STRING_COUNT; i += 4) pts.push(stringTop(i).add(new Vector3(0, NECK_R * 0.7, 0)));
  const last = stringTop(STRING_COUNT - 1);
  pts.push(last.clone().add(new Vector3(0, NECK_R * 0.7, 0)));
  pts.push(new Vector3(BOX_X1 - 0.025, last.y + 0.005, 0));
  pts.push(new Vector3(BOX_X1 - 0.01, boardY(BOX_X1) + 0.012, 0));
  return new CatmullRomCurve3(pts, false, 'centripetal');
}

/**
 * ハープの動かない部分: 台座 (前面にガラス窓)、柱、ネックと糸巻き、共鳴箱と共鳴板、弦の留め具。
 */
export class HarpBody {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];

  constructor(mats: Materials) {
    const mesh = (g: BufferGeometry, mat: Material, shadow = true) => {
      this.geos.push(g);
      const me = new Mesh(g, mat);
      me.castShadow = shadow;
      me.receiveShadow = true;
      this.group.add(me);
      return me;
    };
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: Material) => {
      const me = mesh(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
      me.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      return me;
    };

    // ---- 台座: 枠と、前面の窓 ----
    const B = BASE;
    const W = WINDOW;
    const t = 0.012;
    box(B.x0, B.x1, B.y0, B.y0 + t, -B.z, B.z, mats.walnut);
    box(B.x0, B.x1, B.y1 - t, B.y1, -B.z, B.z, mats.walnut);
    box(B.x0, B.x1, B.y0, B.y1, -B.z, -B.z + t, mats.walnut);
    box(B.x0, B.x0 + t, B.y0, B.y1, -B.z, B.z, mats.walnut);
    box(B.x1 - t, B.x1, B.y0, B.y1, -B.z, B.z, mats.walnut);
    box(B.x0, W.x0, B.y0, B.y1, B.z - t, B.z, mats.walnut);
    box(W.x1, B.x1, B.y0, B.y1, B.z - t, B.z, mats.walnut);
    box(W.x0, W.x1, B.y0, W.y0, B.z - t, B.z, mats.walnut);
    box(W.x0, W.x1, W.y1, B.y1, B.z - t, B.z, mats.walnut);
    // 窓の真鍮の縁
    box(W.x0 - 0.006, W.x1 + 0.006, W.y1, W.y1 + 0.005, B.z, B.z + 0.004, mats.brass);
    box(W.x0 - 0.006, W.x1 + 0.006, W.y0 - 0.005, W.y0, B.z, B.z + 0.004, mats.brass);
    const glass = mesh(new PlaneGeometry(W.x1 - W.x0, W.y1 - W.y0), mats.glass, false);
    glass.position.set((W.x0 + W.x1) / 2, (W.y0 + W.y1) / 2, B.z - t / 2);
    glass.renderOrder = 3;
    // 足
    const footGeo = new SphereGeometry(0.03, 16, 10);
    this.geos.push(footGeo);
    for (const [x, z] of [
      [B.x0 + 0.05, -B.z + 0.05],
      [B.x0 + 0.05, B.z - 0.05],
      [B.x1 - 0.05, -B.z + 0.05],
      [B.x1 - 0.05, B.z - 0.05],
    ]) {
      const f = new Mesh(footGeo, mats.gilt);
      f.position.set(x, B.y0 - 0.002, z);
      f.scale.set(1, 0.85, 1);
      f.castShadow = true;
      this.group.add(f);
    }

    // ---- 共鳴箱と共鳴板 ----
    mesh(loftBox(BOX_X0, BOX_X1, 24, (x) => boardY(x) - 0.004, boxDepth, boxHalfWidth), mats.maple);
    mesh(loftBox(BOX_X0 + 0.01, BOX_X1 - 0.01, 24, boardY, () => 0.004, (x) => boxHalfWidth(x) - 0.008), mats.spruce);
    // 弦の留め具 (共鳴板の中心線に並ぶ小さな玉)
    const eyeGeo = new SphereGeometry(0.0035, 10, 6);
    this.geos.push(eyeGeo);
    const eyes = new InstancedMesh(eyeGeo, mats.brass, STRING_COUNT);
    const m = new Matrix4();
    for (let i = 0; i < STRING_COUNT; i++) {
      const x = stringX(i + LOWEST_MIDI);
      m.makeTranslation(x, boardY(x), 0);
      eyes.setMatrixAt(i, m);
    }
    this.group.add(eyes);

    // ---- 柱 ----
    const neck = neckCurve();
    const pillarTop = neck.getPoint(0).y;
    const pillarGeo = new CylinderGeometry(0.026, 0.03, pillarTop - B.y1, 24, 1);
    const pillar = mesh(pillarGeo, mats.maple);
    pillar.position.set(PILLAR_X, (pillarTop + B.y1) / 2, 0);
    // 柱頭と柱の根元 (金箔の轆轤細工)
    const crown = new LatheGeometry(
      [
        new Vector2(0.026, 0),
        new Vector2(0.034, 0.012),
        new Vector2(0.03, 0.02),
        new Vector2(0.04, 0.04),
        new Vector2(0.044, 0.06),
        new Vector2(0.03, 0.08),
        new Vector2(0.012, 0.1),
        new Vector2(0, 0.105),
      ],
      28,
    );
    const crownMesh = mesh(crown, mats.gilt);
    crownMesh.position.set(PILLAR_X, pillarTop - 0.03, 0);
    const foot = mesh(new CylinderGeometry(0.05, 0.055, 0.03, 28), mats.gilt);
    foot.position.set(PILLAR_X, B.y1 + 0.015, 0);

    // ---- ネックと糸巻き ----
    mesh(tubeAlong(neck.getPoints(160), NECK_R, 14), mats.maple);
    const pinGeo = new CylinderGeometry(0.0022, 0.0022, NECK_R * 2 + 0.03, 8);
    pinGeo.rotateX(Math.PI / 2);
    this.geos.push(pinGeo);
    const pins = new InstancedMesh(pinGeo, mats.brass, STRING_COUNT);
    for (let i = 0; i < STRING_COUNT; i++) {
      const p = stringTop(i);
      // ネックの中心線の、この弦の x での高さ
      let best = neck.getPoint(0);
      let bd = Infinity;
      for (let j = 0; j <= 200; j++) {
        const q = neck.getPoint(j / 200);
        const d = Math.abs(q.x - p.x);
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      m.compose(new Vector3(p.x, best.y, 0), new Quaternion(), new Vector3(1, 1, 1));
      pins.setMatrixAt(i, m);
    }
    pins.castShadow = true;
    this.group.add(pins);
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
  }
}
