import { CylinderGeometry, Group, Mesh, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { pendulumBob, pendulumState, type PendulumPlan } from '../choreography';
import type { Vec3 } from '../layout';
import type { Materials } from './materials';

/**
 * 属音保続 (第 24〜31 小節) で天井のランタンから降りてくる長い振り子。
 * 錘の先のフェルトでバスの G のバーの先端を打つ。
 */
export class Pendulum {
  readonly group = new Group();
  private readonly rod: Mesh;
  private readonly bob = new Group();
  private readonly rodGeo = new CylinderGeometry(0.008, 0.008, 1, 6);
  private readonly bobGeo = new SphereGeometry(1, 32, 20);
  private readonly ringGeo = new TorusGeometry(1, 0.22, 10, 32);
  private readonly up = new Vector3(0, 1, 0);
  private readonly dir = new Vector3();
  private readonly pos: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly plan: PendulumPlan,
    mats: Materials,
  ) {
    this.rod = new Mesh(this.rodGeo, mats.brass);
    this.rod.castShadow = true;
    this.group.add(this.rod);
    const r = plan.bobRadius;
    const ball = new Mesh(this.bobGeo, mats.brass);
    ball.scale.setScalar(r * 0.9);
    ball.castShadow = true;
    this.bob.add(ball);
    // 打面のフェルト (バーの方向を向く帯)
    const felt = new Mesh(this.ringGeo, mats.felt);
    felt.scale.setScalar(r * 0.78);
    this.bob.add(felt);
    this.group.add(this.bob);
    this.group.visible = false;
  }

  update(t: number): void {
    const state = pendulumState(this.plan, t);
    this.group.visible = state.visible;
    if (!state.visible) return;
    const p = pendulumBob(this.plan, state, this.pos);
    const pivot = this.plan.pivot;
    this.bob.position.set(p.x, p.y, p.z);
    // フェルトの輪は振り子の振れる面の中にあり、その縁がバーに当たる
    const a = Math.atan2(this.plan.dir.z, this.plan.dir.x);
    this.bob.rotation.set(0, -a, 0);
    this.dir.set(p.x - pivot.x, p.y - pivot.y, p.z - pivot.z);
    const len = this.dir.length();
    this.rod.scale.set(1, len, 1);
    this.rod.position.set((p.x + pivot.x) / 2, (p.y + pivot.y) / 2, (p.z + pivot.z) / 2);
    this.rod.quaternion.setFromUnitVectors(this.up, this.dir.normalize().negate());
  }

  dispose(): void {
    this.rodGeo.dispose();
    this.bobGeo.dispose();
    this.ringGeo.dispose();
  }
}
