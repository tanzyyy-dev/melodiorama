import { BoxGeometry, CylinderGeometry, Group, Mesh, Shape, ExtrudeGeometry, type BufferGeometry } from 'three';
import { lastIndexAtOrBefore } from '../../../core/timeline/types';
import { OMEGA, type Choreography, type Tooth } from '../choreography';
import { toothLevel } from '../instrument';
import {
  BASE_TOP,
  COMB_ANGLE,
  COMB_R_IN,
  DISC_R,
  DISC_THICK,
  DISC_Y,
  PIN_R,
  STOP_ANGLE,
  STOP_WHEEL_R,
  STOP_WHEEL_SLOTS,
  TOOTH_ROOT_Y,
  TOOTH_THICK,
  TOOTH_TIP_Y,
  TOOTH_WIDTH,
  ENGAGE,
  toothRoot,
} from '../layout';
import type { Materials } from './pyramid';

/** 櫛の支柱の半径位置 (円盤の外) */
export const POST_R = 2.02;
/** 映像上の振動数 = 実際の振動数 / VIS_SLOW (長さの 2 乗に反比例する関係は保つ) */
const VIS_SLOW = 45;

interface ToothView {
  tooth: Tooth;
  pivot: Group;
  pitch: number;
  times: number[];
}

/**
 * 櫛 (鋼の歯が根元の背から並ぶ) と止め車。
 * 歯はピンに先端を持ち上げられ、ピンが先端を離れる瞬間 (= 発音時刻) に弾かれて振動する。
 * 振動の大きさは音の減衰と同じ式 (toothLevel) で小さくなる。
 * 櫛全体は止め車のカムに合わせて上下し、上がっているあいだはピンが先端に掛からない。
 */
export class Comb {
  readonly group = new Group();
  /** 上下する部分 (背と歯) */
  private readonly lifter = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly teeth: ToothView[] = [];
  private readonly star: Mesh;
  private readonly lever: Mesh;

  constructor(
    private readonly choreo: Choreography,
    mats: Materials,
  ) {
    const g = <T extends BufferGeometry>(x: T) => (this.geos.push(x), x);
    this.group.add(this.lifter);
    const c = Math.cos(COMB_ANGLE);
    const s = Math.sin(COMB_ANGLE);

    // 背: 半径方向に伸びる鋼の棒 (ピンの頭より十分高い)
    const inner = COMB_R_IN - 0.06;
    const barLen = POST_R - inner;
    const bar = new Mesh(g(new BoxGeometry(barLen, 0.04, 0.07)), mats.steel);
    bar.position.set(c * (inner + barLen / 2), TOOTH_ROOT_Y + 0.015, s * (inner + barLen / 2));
    bar.rotation.y = -COMB_ANGLE;
    bar.castShadow = true;
    this.lifter.add(bar);
    // 背を支える支柱 (台座に固定。背はこの支柱に沿って上下する)
    const postH = TOOTH_ROOT_Y + 0.1 - BASE_TOP;
    const post = new Mesh(g(new CylinderGeometry(0.045, 0.06, postH, 16)), mats.brass);
    post.position.set(c * POST_R, BASE_TOP + postH / 2, s * POST_R);
    this.group.add(post);
    const sleeve = new Mesh(g(new CylinderGeometry(0.065, 0.065, 0.09, 16)), mats.brass);
    sleeve.position.set(c * POST_R, TOOTH_ROOT_Y + 0.015, s * POST_R);
    this.lifter.add(sleeve);

    // 歯: 長さだけが違う同じ厚さの鋼の板 (片持ち梁)。低い音ほど長い
    for (const tooth of choreo.teeth) {
      const drop = TOOTH_ROOT_Y - TOOTH_TIP_Y;
      const pitch = Math.atan2(drop, tooth.length);
      const len = Math.hypot(tooth.length, drop);
      const geo = g(new BoxGeometry(len, TOOTH_THICK, TOOTH_WIDTH));
      geo.translate(len / 2, 0, 0);
      const pivot = new Group();
      pivot.position.copy(toothRoot(tooth.r));
      pivot.rotation.order = 'YZX';
      pivot.rotation.y = Math.atan2(c, s);
      pivot.rotation.z = -pitch;
      const mesh = new Mesh(geo, mats.steel);
      mesh.castShadow = true;
      pivot.add(mesh);
      this.lifter.add(pivot);
      this.teeth.push({ tooth, pivot, pitch, times: choreo.plucksByTooth[tooth.index].map((p) => p.note.time) });
    }

    // 止め車: 円盤の縁の止めピンに 1 回転に 1 歯ずつ送られる 8 枚歯の星形車と、その下のカム
    const shape = new Shape();
    for (let i = 0; i < STOP_WHEEL_SLOTS * 2; i++) {
      const a = (i * Math.PI) / STOP_WHEEL_SLOTS;
      const r = i % 2 === 0 ? STOP_WHEEL_R : STOP_WHEEL_R * 0.45;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGeo = g(new ExtrudeGeometry(shape, { depth: 0.015, bevelEnabled: false }));
    starGeo.rotateX(-Math.PI / 2);
    this.star = new Mesh(starGeo, mats.brass);
    const sr = DISC_R + 0.03 + STOP_WHEEL_R - 0.03;
    const sy = DISC_Y - DISC_THICK / 2 - 0.007;
    this.star.position.set(Math.cos(STOP_ANGLE) * sr, sy, Math.sin(STOP_ANGLE) * sr);
    this.group.add(this.star);
    const axle = new Mesh(g(new CylinderGeometry(0.012, 0.012, sy - BASE_TOP, 8)), mats.steel);
    axle.position.set(this.star.position.x, (sy + BASE_TOP) / 2, this.star.position.z);
    this.group.add(axle);
    // てこ: カムの動きを櫛の背の袖へ伝える
    const lx = (this.star.position.x + c * POST_R) / 2;
    const lz = (this.star.position.z + s * POST_R) / 2;
    const span = Math.hypot(this.star.position.x - c * POST_R, this.star.position.z - s * POST_R);
    this.lever = new Mesh(g(new BoxGeometry(span, 0.018, 0.025)), mats.brass);
    this.lever.position.set(lx, sy - 0.03, lz);
    this.lever.rotation.y = -Math.atan2(this.star.position.z - s * POST_R, this.star.position.x - c * POST_R);
    this.group.add(this.lever);
  }

  update(t: number): void {
    const lift = this.choreo.combLift(t);
    this.lifter.position.y = lift;
    this.lever.position.y = DISC_Y - DISC_THICK / 2 - 0.037 + lift * 0.5;
    this.star.rotation.y = -(this.choreo.stopWheel(t) * Math.PI * 2) / STOP_WHEEL_SLOTS;

    for (const v of this.teeth) {
      const plucks = this.choreo.plucksByTooth[v.tooth.index];
      let deflect = 0;
      // 次に通るピンが先端を持ち上げる (櫛が下りているときだけ)
      const i = lastIndexAtOrBefore(v.times, t);
      const next = plucks[i + 1];
      if (next) {
        const lead = (2 * PIN_R) / (OMEGA * v.tooth.tipR);
        const u = (t - (next.note.time - lead)) / lead;
        if (u > 0 && u <= 1) deflect += ENGAGE * u * (lift < 1e-4 ? 1 : 0);
      }
      // 弾かれたあとの振動
      if (i >= 0) {
        const p = plucks[i];
        const level = toothLevel(p, next, t);
        const age = t - p.note.time;
        const f = v.tooth.frequency / VIS_SLOW;
        deflect += 0.012 * level * Math.cos(2 * Math.PI * f * age) * Math.min(1, v.tooth.length / 0.2);
      }
      v.pivot.rotation.z = -v.pitch + deflect / v.tooth.length;
    }
  }

  dispose(): void {
    for (const x of this.geos) x.dispose();
  }
}
