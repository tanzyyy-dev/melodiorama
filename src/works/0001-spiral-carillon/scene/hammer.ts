import { CylinderGeometry, Group, Mesh, SphereGeometry, type BufferGeometry } from 'three';
import { hammerAngle, hammerHead, type HammerPlan } from '../choreography';
import type { Vec3 } from '../layout';
import type { Materials } from './materials';

/**
 * 属音保続 (第 24〜31 小節) でバスの G を打つカム式ハンマー。
 * 中央の柱に畳まれて待ち、出番が近づくと腕を下ろす。
 * カムが槌を持ち上げては放し、槌は重力で落ちてバーの中央 (振動の腹) を打つ。
 */
export class Hammer {
  readonly group = new Group();
  private readonly arm = new Group();
  private readonly cam: Mesh;
  private readonly geometries: BufferGeometry[] = [];
  private readonly head: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly plan: HammerPlan,
    mats: Materials,
  ) {
    const add = <T extends BufferGeometry>(g: T) => (this.geometries.push(g), g);
    const { pivot, dir, length, headRadius } = plan;
    this.group.position.set(pivot.x, pivot.y, pivot.z);
    // 腕は局所 x 軸 (半径方向) に沿う。z 軸まわりに回して持ち上げる
    this.group.rotation.y = -Math.atan2(dir.z, dir.x);
    const rod = new Mesh(add(new CylinderGeometry(0.012, 0.012, length, 8)), mats.darkBrass);
    rod.rotation.z = Math.PI / 2;
    rod.position.x = length / 2;
    rod.castShadow = true;
    this.arm.add(rod);
    const head = new Mesh(add(new SphereGeometry(headRadius, 24, 16)), mats.felt);
    head.position.x = length;
    head.castShadow = true;
    this.arm.add(head);
    const socket = new Mesh(add(new CylinderGeometry(0.024, 0.024, 0.05, 12)), mats.brass);
    socket.position.set(length, headRadius * 0.8, 0);
    this.arm.add(socket);
    this.group.add(this.arm);
    // 軸受けとカム (回転する偏心円板)
    const hub = new Mesh(add(new CylinderGeometry(0.03, 0.03, 0.08, 16)), mats.brass);
    hub.rotation.x = Math.PI / 2;
    this.group.add(hub);
    this.cam = new Mesh(add(new CylinderGeometry(0.05, 0.05, 0.02, 24)), mats.brass);
    this.cam.rotation.x = Math.PI / 2;
    this.cam.position.set(0.02, -0.07, 0.05);
    this.group.add(this.cam);
  }

  update(t: number, machine: number): void {
    const angle = hammerAngle(this.plan, t);
    this.arm.rotation.z = angle;
    this.cam.rotation.y = machine * 3;
    hammerHead(this.plan, angle, this.head);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
  }
}
