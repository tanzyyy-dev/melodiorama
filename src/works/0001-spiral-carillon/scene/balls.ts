import { InstancedMesh, Matrix4, SphereGeometry, type MeshStandardMaterial } from 'three';
import { ballState, type Choreography } from '../choreography';
import { BALL_R, type Vec3 } from '../layout';

/**
 * 装置の中のすべての鉄球 (弾倉・落下・漏斗・リフト・輪)。
 * 位置はすべて振り付けの区間から音楽時刻 t の関数として求める。
 * 溜めの中 (台座の内部) にある球は描かない。
 */
export class Balls {
  readonly mesh: InstancedMesh;
  private readonly geo = new SphereGeometry(BALL_R, 20, 14);
  private readonly m = new Matrix4();
  private readonly p: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly choreo: Choreography,
    steel: MeshStandardMaterial,
  ) {
    this.mesh = new InstancedMesh(this.geo, steel, choreo.tracks.length);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  update(t: number): void {
    let n = 0;
    for (const track of this.choreo.tracks) {
      if (!ballState(this.choreo, track, t, this.p)) continue;
      this.m.makeTranslation(this.p.x, this.p.y, this.p.z);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mesh.dispose();
  }
}
