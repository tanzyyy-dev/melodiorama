import { CylinderGeometry, Group, Mesh, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { BOWL_Y0, LIFT_BOTTOM_Y, LIFT_EXIT_ANGLE, LIFT_LANE_R, LIFT_PITCH, LIFT_R, LIFT_TOP_Y } from '../layout';
import { BALL_R } from '../physics';
import { tubeAlong } from './geometry';
import type { Materials } from './materials';

const WIRE_R = 0.007;

/**
 * 中央のリフト (ねじ式)。ガラスの柱の中でコイルが回り、2 本の固定された案内棒が球の回転を止めるので、
 * コイルの 1 回転ごとに球は 1 ピッチずつ真上へ押し上げられる。装置の中で球を上へ運ぶのはこのリフトだけで、
 * 台座の中の電動機がベルトで回す (台座の窓から、回る滑車が見える)。
 */
export class Lift {
  readonly group = new Group();
  private readonly coil: Mesh;
  private readonly pulley: Mesh;
  private readonly geos: BufferGeometry[] = [];

  constructor(mats: Materials) {
    const add = <T extends BufferGeometry>(g: T) => (this.geos.push(g), g);
    const y0 = BOWL_Y0 - 0.02;
    const y1 = LIFT_TOP_Y + 0.05;
    const h = y1 - y0;
    const column = new Mesh(add(new CylinderGeometry(LIFT_R, LIFT_R, h, 40, 1, true)), mats.glass);
    column.position.y = y0 + h / 2;
    column.renderOrder = 2;
    this.group.add(column);
    for (const y of [y0 + 0.02, (y0 + y1) / 2, y1]) {
      const band = new Mesh(add(new TorusGeometry(LIFT_R + 0.004, 0.01, 8, 40)), mats.brass);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      this.group.add(band);
    }
    // コイル: 案内溝の方角で、コイルの高さが球の下面に一致する
    const base = LIFT_BOTTOM_Y - BALL_R - WIRE_R - (LIFT_PITCH * LIFT_EXIT_ANGLE) / (Math.PI * 2) - LIFT_PITCH * 2;
    const turns = (y1 - 0.02 - base) / LIFT_PITCH;
    const pts: Vector3[] = [];
    const perTurn = 18;
    for (let i = 0; i <= turns * perTurn; i++) {
      const th = (i / perTurn) * Math.PI * 2;
      pts.push(new Vector3(Math.cos(th) * LIFT_LANE_R, base + (i / perTurn) * LIFT_PITCH, Math.sin(th) * LIFT_LANE_R));
    }
    this.coil = new Mesh(add(tubeAlong(pts, WIRE_R, 6)), mats.brass);
    this.group.add(this.coil);
    const axle = new Mesh(add(new CylinderGeometry(0.012, 0.012, h, 8)), mats.iron);
    axle.position.y = y0 + h / 2;
    this.group.add(axle);
    // 案内棒 (固定)
    const c = Math.cos(LIFT_EXIT_ANGLE);
    const s = Math.sin(LIFT_EXIT_ANGLE);
    for (const side of [-1, 1]) {
      const off = side * (BALL_R + 0.01);
      const rod = new Mesh(add(new CylinderGeometry(0.005, 0.005, h, 6)), mats.iron);
      rod.position.set(c * LIFT_LANE_R - s * off, y0 + h / 2, s * LIFT_LANE_R + c * off);
      this.group.add(rod);
    }
    // 頂上のふた
    const cap = new Mesh(add(new CylinderGeometry(LIFT_R + 0.02, LIFT_R + 0.02, 0.05, 32)), mats.iron);
    cap.position.y = y1 + 0.05;
    this.group.add(cap);
    // 台座の電動機の滑車 (漏斗の下、台座の窓から見える)
    this.pulley = new Mesh(add(new CylinderGeometry(0.09, 0.09, 0.03, 24)), mats.brass);
    this.pulley.position.set(0, 0.06, 0);
    this.group.add(this.pulley);
  }

  /** phase: コイルの累積回転数 */
  update(phase: number): void {
    this.coil.rotation.y = -Math.PI * 2 * (phase % 1);
    this.pulley.rotation.y = -Math.PI * 2 * ((phase * 0.5) % 1);
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
  }
}
