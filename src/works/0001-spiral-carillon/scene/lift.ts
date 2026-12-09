import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mulberry32 } from '../../../core/audio/reverb';
import { EMITTER } from '../layout';
import type { Materials } from './materials';
import { PLINTH_TOP } from './tower';

// カメラが回り込まない方角に置き、演奏の邪魔をしない
export const LIFT_ANGLE = 5.8;
const LIFT_R = 1.95;
const LIFT_BOTTOM = 0.05;
const LIFT_TOP = EMITTER.y + 0.3;
const SCREW_R = 0.06;
const SCREW_PITCH = 0.22;
const COUNT = 16;

/**
 * 塔の横に立つ螺旋揚水機 (アルキメデスのねじ)。受け皿に戻ったビー玉を
 * ランタンへ運び上げる、装置の「循環」を見せるための仕掛け。
 * 回転量は装置の稼働量 (machine) で決まり、一時停止中は止まる。
 */
export class Lift {
  readonly group = new Group();
  private readonly screw: Mesh;
  private readonly marbles: InstancedMesh;
  private readonly chute: CatmullRomCurve3;
  private readonly geometries: BufferGeometry[] = [];
  private readonly ownMaterials: MeshStandardMaterial[] = [];
  private readonly base = new Vector3();
  private readonly m = new Matrix4();
  private readonly v = new Vector3();

  constructor(mats: Materials) {
    const c = Math.cos(LIFT_ANGLE);
    const s = Math.sin(LIFT_ANGLE);
    this.base.set(c * LIFT_R, 0, s * LIFT_R);
    const height = LIFT_TOP - LIFT_BOTTOM;

    const tube = new Mesh(this.add(new CylinderGeometry(0.12, 0.12, height, 32, 1, true)), mats.glass);
    tube.position.set(this.base.x, LIFT_BOTTOM + height / 2, this.base.z);
    tube.material.side = DoubleSide;
    this.group.add(tube);
    for (const y of [LIFT_BOTTOM + 0.02, LIFT_TOP]) {
      const band = new Mesh(this.add(new CylinderGeometry(0.135, 0.135, 0.05, 32)), mats.brass);
      band.position.set(this.base.x, y, this.base.z);
      this.group.add(band);
    }
    const foot = new Mesh(this.add(new CylinderGeometry(0.22, 0.28, 0.08, 32)), mats.wood);
    foot.position.set(this.base.x, 0.04, this.base.z);
    this.group.add(foot);

    // ねじ本体
    const pts: Vector3[] = [];
    const turns = height / SCREW_PITCH;
    for (let i = 0; i <= turns * 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push(new Vector3(Math.cos(a) * SCREW_R, LIFT_BOTTOM + (i / 24) * SCREW_PITCH, Math.sin(a) * SCREW_R));
    }
    this.screw = new Mesh(this.add(new TubeGeometry(new CatmullRomCurve3(pts), Math.ceil(turns * 24), 0.012, 6, false)), mats.brass);
    this.screw.position.set(this.base.x, 0, this.base.z);
    this.group.add(this.screw);
    const axle = new Mesh(this.add(new CylinderGeometry(0.014, 0.014, height, 8)), mats.darkBrass);
    axle.position.set(this.base.x, LIFT_BOTTOM + height / 2, this.base.z);
    this.group.add(axle);

    // 頂上からランタンへのとい
    const top = new Vector3(this.base.x, LIFT_TOP, this.base.z);
    const lantern = new Vector3(EMITTER.x, EMITTER.y + 0.2, EMITTER.z);
    const mid = top.clone().lerp(lantern, 0.5).setY(LIFT_TOP + 0.45);
    this.chute = new CatmullRomCurve3([top, top.clone().lerp(mid, 0.5).setY(LIFT_TOP + 0.35), mid, lantern]);
    const chuteMesh = new Mesh(this.add(new TubeGeometry(this.chute, 64, 0.05, 10, false)), mats.glass);
    this.group.add(chuteMesh);
    const rail = new Mesh(this.add(new TubeGeometry(this.chute, 64, 0.012, 6, false)), mats.brass);
    rail.position.y = -0.05;
    this.group.add(rail);

    // 台座の受け皿からリフトの足元へ (床下の通路の入口)
    const inlet = new Mesh(this.add(new CylinderGeometry(0.06, 0.06, LIFT_R - 1.6, 12)), mats.darkBrass);
    inlet.rotation.set(0, -LIFT_ANGLE, Math.PI / 2);
    inlet.position.set(c * (LIFT_R + 1.6) * 0.5, PLINTH_TOP * 0.35, s * (LIFT_R + 1.6) * 0.5);
    this.group.add(inlet);

    const rand = mulberry32(5);
    const palette = [0xffd27a, 0xc27448, 0xcbeaff, 0xe0d6ff];
    const geo = this.add(new SphereGeometry(0.05, 16, 10));
    const mat = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.25 });
    this.ownMaterials.push(mat);
    this.marbles = new InstancedMesh(geo, mat, COUNT);
    for (let i = 0; i < COUNT; i++) {
      this.marbles.setColorAt(i, new Color(palette[Math.floor(rand() * palette.length)]));
    }
    this.group.add(this.marbles);
    this.update(0);
  }

  private add<T extends BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  /** machine: 装置の累積稼働量 (秒) */
  update(machine: number): void {
    const climb = machine * 0.32; // 上昇速度 (単位/秒)
    this.screw.rotation.y = -(climb / SCREW_PITCH) * Math.PI * 2;
    const height = LIFT_TOP - LIFT_BOTTOM;
    const chuteLen = 2.2;
    const total = height + chuteLen;
    for (let i = 0; i < COUNT; i++) {
      const d = (((climb + (i / COUNT) * total) % total) + total) % total;
      if (d < height) {
        // ねじ山に押されて、向きを変えずにまっすぐ昇る
        const a = LIFT_ANGLE;
        this.v.set(this.base.x + Math.cos(a) * SCREW_R, LIFT_BOTTOM + d + 0.05, this.base.z + Math.sin(a) * SCREW_R);
      } else {
        this.chute.getPointAt(Math.min(1, (d - height) / chuteLen), this.v);
      }
      this.m.makeTranslation(this.v.x, this.v.y, this.v.z);
      this.marbles.setMatrixAt(i, this.m);
    }
    this.marbles.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.ownMaterials) m.dispose();
    this.marbles.dispose();
  }
}

