import { InstancedMesh, Matrix4, SphereGeometry, Vector3, type MeshStandardMaterial } from 'three';
import { ballPosition, type Choreography } from '../choreography';
import { BALL_R } from '../physics';

/**
 * 装置の中のすべての鉄球。位置は振り付けの区間から音楽時刻 t の関数として求める。
 * 台座の中の溜めにある球は描かない。
 */
export class Balls {
  readonly mesh: InstancedMesh;
  private readonly geo = new SphereGeometry(BALL_R, 20, 14);
  private readonly m = new Matrix4();
  private readonly p = new Vector3();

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
      if (!ballPosition(this.choreo, track, t, this.p)) continue;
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
