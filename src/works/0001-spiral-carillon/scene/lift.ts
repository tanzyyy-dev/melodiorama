import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { ANGLE0, BAR_END_R, CROWN_Y, PLINTH_TOP, STEP_ANGLE } from '../layout';
import type { Materials } from './materials';

export const COLUMN_R = 0.12;
/** リフトの頂上 (ここから球は 4 本の樋を転がり下りて冠の輪へ入る) */
export const LIFT_TOP = CROWN_Y + 0.4;
const SCREW_R = 0.07;
const SCREW_PITCH = 0.2;
const SPOKES = 4;
const BALL_R = 0.05;

/**
 * 中央のリフト (アルキメデスのねじ)。樋に集まった鉄球を頂上まで運び上げる。
 * 装置の中で球を「上へ」運ぶのはこのリフトだけで、ゼンマイの力で回る。
 * 頂上から冠の輪までは、下り勾配の樋を重力で転がる。
 */
export class Lift {
  readonly group = new Group();
  readonly lanternMaterial: MeshStandardMaterial;
  private readonly screw: Mesh;
  private readonly balls: InstancedMesh;
  private readonly spokes: CatmullRomCurve3[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly m = new Matrix4();
  private readonly v = new Vector3();

  constructor(mats: Materials) {
    const add = <T extends BufferGeometry>(g: T) => (this.geometries.push(g), g);
    const height = LIFT_TOP - PLINTH_TOP;
    const tube = new Mesh(add(new CylinderGeometry(COLUMN_R, COLUMN_R, height, 32, 1, true)), mats.glass);
    tube.position.y = PLINTH_TOP + height / 2;
    this.group.add(tube);
    for (const y of [PLINTH_TOP + 0.03, LIFT_TOP]) {
      const band = new Mesh(add(new CylinderGeometry(COLUMN_R + 0.015, COLUMN_R + 0.015, 0.05, 32)), mats.brass);
      band.position.y = y;
      this.group.add(band);
    }
    const pts: Vector3[] = [];
    const turns = height / SCREW_PITCH;
    for (let i = 0; i <= turns * 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push(new Vector3(Math.cos(a) * SCREW_R, PLINTH_TOP + (i / 24) * SCREW_PITCH, Math.sin(a) * SCREW_R));
    }
    this.screw = new Mesh(add(new TubeGeometry(new CatmullRomCurve3(pts), Math.ceil(turns * 24), 0.012, 6, false)), mats.brass);
    this.group.add(this.screw);
    const axle = new Mesh(add(new CylinderGeometry(0.016, 0.016, height, 8)), mats.darkBrass);
    axle.position.y = PLINTH_TOP + height / 2;
    this.group.add(axle);

    // 頂上から冠の輪への下り樋 (すべてのバーと管より上を通る)
    for (let i = 0; i < SPOKES; i++) {
      const a = ANGLE0 + STEP_ANGLE * (0.5 + i * 12);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const curve = new CatmullRomCurve3([
        new Vector3(c * COLUMN_R, LIFT_TOP - 0.02, s * COLUMN_R),
        new Vector3(c * 0.6, LIFT_TOP - 0.13, s * 0.6),
        new Vector3(c * (BAR_END_R - 0.05), CROWN_Y + 0.06, s * (BAR_END_R - 0.05)),
      ]);
      this.spokes.push(curve);
      const chute = new Mesh(add(new TubeGeometry(curve, 32, 0.016, 6, false)), mats.brass);
      chute.position.y = -BALL_R - 0.01;
      this.group.add(chute);
    }

    // 頂上のランタン (装置を照らす灯り)
    this.lanternMaterial = new MeshStandardMaterial({
      color: 0xfff1d6,
      emissive: new Color(0xffc477),
      emissiveIntensity: 0.6,
      roughness: 0.2,
      transparent: true,
      opacity: 0.92,
    });
    const globe = new Mesh(add(new SphereGeometry(0.15, 32, 24)), this.lanternMaterial);
    globe.position.y = LIFT_TOP + 0.2;
    this.group.add(globe);
    const cap = new Mesh(add(new CylinderGeometry(0.08, 0.13, 0.09, 24)), mats.brass);
    cap.position.y = LIFT_TOP + 0.38;
    this.group.add(cap);
    const collar = new Mesh(add(new TorusGeometry(0.11, 0.02, 10, 32)), mats.darkBrass);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = LIFT_TOP + 0.06;
    this.group.add(collar);

    this.balls = new InstancedMesh(add(new SphereGeometry(BALL_R, 16, 10)), mats.steel, 48);
    this.group.add(this.balls);
    this.update(0);
  }

  /** machine: 装置の累積稼働量 (秒)。一時停止中は進まない */
  update(machine: number): void {
    const climb = machine * 0.36;
    this.screw.rotation.y = -(climb / SCREW_PITCH) * Math.PI * 2;
    const height = LIFT_TOP - PLINTH_TOP;
    let k = 0;
    // ねじ山に押されて、向きを変えずにまっすぐ昇る
    const gap = 0.16;
    for (let d = ((climb % gap) + gap) % gap; d < height - 0.05 && k < 36; d += gap) {
      this.m.makeTranslation(SCREW_R * 0.3, PLINTH_TOP + d + 0.03, 0);
      this.balls.setMatrixAt(k++, this.m);
    }
    // 下り樋を転がる球
    const roll = machine * 0.5;
    for (let i = 0; i < SPOKES; i++) {
      for (let j = 0; j < 2; j++) {
        const u = (((roll + i * 0.37 + j * 0.5) % 1) + 1) % 1;
        this.spokes[i].getPointAt(u, this.v);
        this.m.makeTranslation(this.v.x, this.v.y, this.v.z);
        this.balls.setMatrixAt(k++, this.m);
      }
    }
    this.balls.count = k;
    this.balls.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.lanternMaterial.dispose();
    this.balls.dispose();
  }
}
