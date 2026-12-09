import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import {
  BALL_R,
  CHUTE_END,
  COLUMN_R,
  LANE_ANGLE,
  LANE_R,
  LEDGE_END,
  LIFT_BOTTOM_Y,
  LIFT_PITCH,
  LIFT_TOP_Y,
  polar,
  type Vec3,
} from '../layout';
import type { Materials } from './materials';

/** ランプの高さ */
export const LAMP_Y = LIFT_TOP_Y + 0.36;
const WIRE_R = 0.008;
const HUB_TOP = LIFT_BOTTOM_Y - BALL_R - 0.015;

/**
 * 中央のリフト (螺旋コイル式)。
 * ガラス筒の中でコイルが回り、2 本の固定された案内棒が球の回転を止めるので、
 * コイルの 1 回転ごとに球は 1 ピッチずつ真上へ押し上げられる。
 * 装置の中で球を上へ運ぶのはこのリフトだけで、ゼンマイの力で回る。
 * 頂上ではコイルの最上段が球を棚へ押し出し、球は樋を転がって分配の輪へ向かう。
 */
export class Lift {
  readonly group = new Group();
  readonly lampMaterial: MeshStandardMaterial;
  private readonly coil: Mesh;
  private readonly geometries: BufferGeometry[] = [];

  constructor(mats: Materials) {
    const add = <T extends BufferGeometry>(g: T) => (this.geometries.push(g), g);
    const colTop = LIFT_TOP_Y - BALL_R - 0.012;
    const h = colTop - HUB_TOP;
    const column = new Mesh(add(new CylinderGeometry(COLUMN_R, COLUMN_R, h, 40, 1, true)), mats.glass);
    column.position.y = HUB_TOP + h / 2;
    this.group.add(column);
    for (const y of [HUB_TOP + 0.02, colTop]) {
      const band = new Mesh(add(new TorusGeometry(COLUMN_R + 0.004, 0.012, 8, 40)), mats.brass);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      this.group.add(band);
    }

    // コイル: 回転角 ψ のとき、案内溝の方角でのコイルの高さが球の下面に一致する
    const base = LIFT_BOTTOM_Y - BALL_R - WIRE_R - (LIFT_PITCH * LANE_ANGLE) / (Math.PI * 2) - LIFT_PITCH * 4;
    const turns = (colTop - WIRE_R - base) / LIFT_PITCH;
    const pts: Vector3[] = [];
    const perTurn = 20;
    for (let i = 0; i <= turns * perTurn; i++) {
      const th = (i / perTurn) * Math.PI * 2;
      pts.push(new Vector3(Math.cos(th) * LANE_R, base + (i / perTurn) * LIFT_PITCH, Math.sin(th) * LANE_R));
    }
    this.coil = new Mesh(add(new TubeGeometry(new CatmullRomCurve3(pts), Math.ceil(turns * perTurn), WIRE_R, 6, false)), mats.brass);
    this.group.add(this.coil);
    const axle = new Mesh(add(new CylinderGeometry(0.014, 0.014, h, 8)), mats.darkBrass);
    axle.position.y = HUB_TOP + h / 2;
    this.group.add(axle);
    // 案内棒 (固定)
    const rodGeo = add(new CylinderGeometry(0.006, 0.006, h, 6));
    const c = Math.cos(LANE_ANGLE);
    const s = Math.sin(LANE_ANGLE);
    for (const side of [-1, 1]) {
      const off = side * (BALL_R + 0.012);
      const rod = new Mesh(rodGeo, mats.darkBrass);
      rod.position.set(c * LANE_R - s * off, HUB_TOP + h / 2, s * LANE_R + c * off);
      this.group.add(rod);
    }

    // 頂上の棚と、輪の始点へ下る樋
    const floor = (a: Vec3, b: Vec3, width: number) => {
      const p0 = new Vector3(a.x, a.y - BALL_R - 0.004, a.z);
      const p1 = new Vector3(b.x, b.y - BALL_R - 0.004, b.z);
      const len = p0.distanceTo(p1);
      const plate = new Mesh(add(new BoxGeometry(len, 0.008, width)), mats.brass);
      plate.position.copy(p0).add(p1).multiplyScalar(0.5);
      plate.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), p1.clone().sub(p0).normalize());
      plate.castShadow = true;
      this.group.add(plate);
      for (const side of [-1, 1]) {
        const off = side * (BALL_R + 0.012);
        const q0 = p0.clone().add(new Vector3(-s * off, BALL_R * 0.65, c * off));
        const q1 = p1.clone().add(new Vector3(-s * off, BALL_R * 0.65, c * off));
        const rail = new Mesh(add(new CylinderGeometry(0.007, 0.007, len, 6)), mats.brass);
        rail.position.copy(q0).add(q1).multiplyScalar(0.5);
        rail.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), q1.clone().sub(q0).normalize());
        this.group.add(rail);
      }
    };
    floor(polar(LANE_ANGLE, LANE_R - BALL_R, LIFT_TOP_Y), LEDGE_END, 2 * BALL_R + 0.02);
    floor(LEDGE_END, CHUTE_END, 2 * BALL_R + 0.02);

    // ランプ: ケースの梁が集まる輪の上に載る
    const crown = new Mesh(add(new TorusGeometry(COLUMN_R + 0.02, 0.016, 8, 40)), mats.brass);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = LIFT_TOP_Y + 0.16;
    this.group.add(crown);
    const strutGeo = add(new CylinderGeometry(0.008, 0.008, LAMP_Y - 0.12 - (LIFT_TOP_Y + 0.16), 6));
    for (let i = 0; i < 3; i++) {
      const a = LANE_ANGLE + Math.PI / 3 + (i * Math.PI * 2) / 3;
      const strut = new Mesh(strutGeo, mats.darkBrass);
      strut.position.set(Math.cos(a) * (COLUMN_R + 0.02), (LAMP_Y - 0.12 + LIFT_TOP_Y + 0.16) / 2, Math.sin(a) * (COLUMN_R + 0.02));
      this.group.add(strut);
    }
    const cup = new Mesh(add(new CylinderGeometry(0.12, COLUMN_R + 0.03, 0.06, 32)), mats.brass);
    cup.position.y = LAMP_Y - 0.12;
    this.group.add(cup);
    this.lampMaterial = new MeshStandardMaterial({
      color: 0xfff1d6,
      emissive: new Color(0xffc477),
      emissiveIntensity: 1.6,
      roughness: 0.2,
      transparent: true,
      opacity: 0.92,
    });
    const globe = new Mesh(add(new SphereGeometry(0.13, 32, 24)), this.lampMaterial);
    globe.position.y = LAMP_Y;
    this.group.add(globe);
    const cap = new Mesh(add(new CylinderGeometry(0.06, 0.1, 0.07, 24)), mats.brass);
    cap.position.y = LAMP_Y + 0.15;
    this.group.add(cap);
  }

  /** phase: コイルの累積回転数 */
  update(phase: number): void {
    this.coil.rotation.y = Math.PI * 2 * (phase % 1);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.lampMaterial.dispose();
  }
}
