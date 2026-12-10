import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { damperContact, type Damping } from '../damper';
import { BOARD_SLOPE, DAMPER_OFFSET, RAIL_LEFT_X, RAIL_Z, SHUTTLE_COUNT, boardY, railRightX, railY } from '../harp';
import { HOME_X, shuttlePose, type ShuttlePlan, type ShuttlePose } from '../shuttles';
import { TIP_RADIUS } from '../vibration';
import type { Materials } from './materials';

/** 台車の寸法 (レールに沿った長さ・高さ・奥行き) */
export const CARRIAGE = { len: 0.026, h: 0.013, d: 0.02 } as const;
export const PULLEY_R = 0.0048;
export const CORD_OFFSET = PULLEY_R;
/** ピックの先の z: 引っ込めたとき / 差し込んだとき */
export const TIP_Z_OUT = 0.022;
export const TIP_Z_IN = -0.0012;
export const ROD_LEN = 0.034;
/** 右端の支柱の z (台車の前面より手前) */
export const POST_Z = 0.08;
/** ダンパーの棒: 断面の大きさと、離れているとき・触れているときの前面の z */
export const DAMPER_BAR = { h: 0.006, d: 0.006, zRest: -0.016, zContact: -0.0003, x0: -0.025, x1: 1.245 } as const;

export function tipZ(q: number): number {
  return TIP_Z_OUT + (TIP_Z_IN - TIP_Z_OUT) * q;
}

export function damperFrontZ(p: number): number {
  return DAMPER_BAR.zRest + (DAMPER_BAR.zContact - DAMPER_BAR.zRest) * p;
}

const SLOPE_ANGLE = Math.atan(BOARD_SLOPE);
const ACROSS = new Vector3(-BOARD_SLOPE, 1, 0).normalize();

interface Carriage {
  body: Group;
  rod: Mesh;
  tip: Mesh;
  pulleyL: Mesh;
  pulleyR: Mesh;
}

/**
 * 動く機構: 8 本のレールと台車、台車を引く紐とプーリー、駆動柱、右端の支柱、ダンパーの棒。
 * 台車は紐に引かれて走り (プーリーは走った距離 / 半径だけ回る)、差し棒でピックを出し入れする。
 */
export class Mechanism {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly carriages: Carriage[] = [];
  private readonly damperBar: Group;
  private readonly links: Mesh[] = [];
  private readonly pose: ShuttlePose = { x: 0, q: 0 };

  constructor(
    private readonly plan: ShuttlePlan,
    private readonly damping: Damping,
    mats: Materials,
  ) {
    const add = <T extends BufferGeometry>(g: T) => (this.geos.push(g), g);
    const rod = (a: Vector3, b: Vector3, r: number, mat: Material, seg = 8) => {
      const len = a.distanceTo(b);
      const me = new Mesh(add(new CylinderGeometry(r, r, len, seg)), mat);
      me.position.copy(a).add(b).multiplyScalar(0.5);
      me.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
      me.castShadow = true;
      this.group.add(me);
      return me;
    };

    const pulleyGeo = add(new CylinderGeometry(PULLEY_R, PULLEY_R, 0.004, 18));
    pulleyGeo.rotateX(Math.PI / 2);
    const spokeGeo = add(new BoxGeometry(PULLEY_R * 1.7, 0.0012, 0.0045));
    const bodyGeo = add(new BoxGeometry(CARRIAGE.len, CARRIAGE.h, CARRIAGE.d));
    const capGeo = add(new BoxGeometry(CARRIAGE.len * 0.6, CARRIAGE.h * 0.5, 0.003));
    const rodGeo = add(new CylinderGeometry(0.0012, 0.0012, ROD_LEN, 8));
    rodGeo.rotateX(Math.PI / 2);
    const tipGeo = add(new BoxGeometry(TIP_RADIUS * 2, 0.005, TIP_RADIUS * 2));

    for (let k = 0; k < SHUTTLE_COUNT; k++) {
      const xL = RAIL_LEFT_X;
      const xR = railRightX(k);
      const a = new Vector3(xL, railY(k, xL), RAIL_Z);
      const b = new Vector3(xR, railY(k, xR), RAIL_Z);
      // レール (鋼の丸棒) と、上下 2 本の紐
      rod(a, b, 0.0015, mats.steel);
      for (const s of [-1, 1]) {
        const off = ACROSS.clone().multiplyScalar(s * CORD_OFFSET);
        rod(a.clone().add(off), b.clone().add(off), 0.0005, mats.cord, 5);
      }
      // プーリー (左: 駆動、右: 遊び車)
      const mkPulley = (p: Vector3) => {
        const g = new Mesh(pulleyGeo, mats.brass);
        g.position.copy(p);
        const sp = new Mesh(spokeGeo, mats.iron);
        sp.position.z = 0.0003;
        g.add(sp);
        g.castShadow = true;
        this.group.add(g);
        return g;
      };
      const pulleyL = mkPulley(a);
      const pulleyR = mkPulley(b);
      // 左のプーリーの軸は、弦のない左端で弦の平面を抜けて駆動柱へ
      rod(a, new Vector3(xL, a.y, -0.04), 0.0016, mats.steel);
      // 右の遊び車の軸受け: 手前の支柱から腕を出す
      const postTop = new Vector3(xR, b.y, POST_Z);
      rod(b, postTop, 0.0016, mats.brass);
      rod(new Vector3(xR, boardY(xR) - 0.004, POST_Z), postTop.clone().add(new Vector3(0, 0.002, 0)), 0.0022, mats.brass);

      // 台車: 真鍮の箱、差し棒、革のピック
      const body = new Group();
      const box = new Mesh(bodyGeo, mats.brass);
      box.castShadow = true;
      body.add(box);
      const cap = new Mesh(capGeo, mats.iron);
      cap.position.z = CARRIAGE.d / 2 + 0.0015;
      body.add(cap);
      body.rotation.z = SLOPE_ANGLE;
      this.group.add(body);
      const rodMesh = new Mesh(rodGeo, mats.steel);
      this.group.add(rodMesh);
      const tip = new Mesh(tipGeo, mats.leather);
      this.group.add(tip);
      this.carriages.push({ body, rod: rodMesh, tip, pulleyL, pulleyR });
    }
    // 駆動柱 (弦の平面の裏、左端)
    const colY0 = boardY(RAIL_LEFT_X) - 0.004;
    const colY1 = railY(SHUTTLE_COUNT - 1, RAIL_LEFT_X) + 0.02;
    const col = new Mesh(add(new BoxGeometry(0.03, colY1 - colY0, 0.04)), mats.iron);
    col.position.set(RAIL_LEFT_X, (colY0 + colY1) / 2, -0.06);
    col.castShadow = true;
    this.group.add(col);

    // ダンパーの棒: 真鍮の背板にフェルト。両端は共鳴箱の裏から立つ腕で前後に動く
    this.damperBar = new Group();
    const len = (DAMPER_BAR.x1 - DAMPER_BAR.x0) * Math.hypot(1, BOARD_SLOPE);
    const back = new Mesh(add(new BoxGeometry(len, DAMPER_BAR.h, DAMPER_BAR.d * 0.6)), mats.brass);
    back.position.z = -DAMPER_BAR.d * 0.7;
    back.castShadow = true;
    const felt = new Mesh(add(new BoxGeometry(len, DAMPER_BAR.h * 0.9, DAMPER_BAR.d * 0.4)), mats.felt);
    felt.position.z = -DAMPER_BAR.d * 0.2;
    this.damperBar.add(back, felt);
    this.damperBar.rotation.z = SLOPE_ANGLE;
    const xm = (DAMPER_BAR.x0 + DAMPER_BAR.x1) / 2;
    this.damperBar.position.set(xm, boardY(xm) + DAMPER_OFFSET, 0);
    this.group.add(this.damperBar);
    const linkGeo = add(new CylinderGeometry(0.0018, 0.0018, 1, 8));
    for (let j = 0; j < 2; j++) {
      const l = new Mesh(linkGeo, mats.brass);
      l.castShadow = true;
      this.group.add(l);
      this.links.push(l);
    }
  }

  update(t: number): void {
    const q = new Quaternion();
    for (let k = 0; k < SHUTTLE_COUNT; k++) {
      const c = this.carriages[k];
      shuttlePose(this.plan, k, t, this.pose);
      const x = this.pose.x;
      const y = railY(k, x);
      c.body.position.set(x, y, RAIL_Z);
      const zt = tipZ(this.pose.q);
      c.tip.position.set(x, y, zt);
      c.rod.position.set(x, y, zt + ROD_LEN / 2);
      // 紐は台車に留めてあるので、プーリーは台車が走った距離 / 半径だけ回る
      const along = (x - HOME_X) * Math.hypot(1, BOARD_SLOPE);
      c.pulleyL.rotation.z = -along / PULLEY_R;
      c.pulleyR.rotation.z = -along / PULLEY_R;
    }
    const p = damperContact(this.damping, t);
    const zf = damperFrontZ(p);
    this.damperBar.position.z = zf;
    // 腕: 共鳴箱の上面の奥 (z = −0.04) の支点から棒の端の裏へ
    for (let j = 0; j < 2; j++) {
      const x = j === 0 ? DAMPER_BAR.x0 : DAMPER_BAR.x1;
      const from = new Vector3(x, boardY(x) - 0.004, -0.04);
      const to = new Vector3(x, boardY(x) + DAMPER_OFFSET, zf - DAMPER_BAR.d);
      const l = this.links[j];
      l.position.copy(from).add(to).multiplyScalar(0.5);
      l.scale.set(1, from.distanceTo(to), 1);
      l.quaternion.copy(q.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    }
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
  }
}
