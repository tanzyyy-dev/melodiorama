import {
  BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, SphereGeometry, Vector3,
} from 'three';
import { lastIndexAtOrBefore } from '../../../core/timeline/types';
import { ringTime } from '../instrument';
import { NODE, PLATES, THICKNESS, TREE, along, branchRadius, cross, hammerHead, type Plate, type Vec3 } from '../layout';
import { hammerAt, type Motion } from '../motion';
import type { Materials } from './materials';

const v3 = (p: Vec3) => new Vector3(p.x, p.y, p.z);
const Y = new Vector3(0, 1, 0);

/** 板の行列: x = 長さの向き (外向き)、y = 面の法線、z = 幅 */
function plateMatrix(plate: Plate, offset: number, out: Matrix4) {
  const x = v3(plate.radial);
  const y = v3(plate.normal);
  const z = v3(cross(plate.radial, plate.normal));
  out.makeBasis(x.multiplyScalar(plate.length), y.multiplyScalar(THICKNESS), z.multiplyScalar(plate.width));
  out.setPosition(v3(along(plate.center, plate.normal, offset)));
  return out;
}

/** a から b へ伸びる単位円柱 (高さ 1, 半径 1) の行列 */
function rodMatrix(a: Vector3, b: Vector3, radius: number, out: Matrix4) {
  const d = b.clone().sub(a);
  const q = new Quaternion().setFromUnitVectors(Y, d.clone().normalize());
  return out.compose(a.clone().lerp(b, 0.5), q, new Vector3(radius, d.length(), radius));
}

export function buildTree(m: Materials, motion: Motion) {
  const group = new Group();

  // 幹と枝: 先へ行くほど細くなる鋳物の管。分かれ目に節の玉を置く
  for (const b of TREE) {
    const geometry = new CylinderGeometry(branchRadius(b, b.length), b.radius, b.length, 14, 1);
    const mesh = new Mesh(geometry, m.bark);
    mesh.position.copy(v3(along(b.base, b.axis, b.length / 2)));
    mesh.quaternion.setFromUnitVectors(Y, v3(b.axis));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (b.depth < 3) {
      const knot = new Mesh(new SphereGeometry(branchRadius(b, b.length) * 1.12, 14, 10), m.bark);
      knot.position.copy(v3(b.tip));
      knot.castShadow = true;
      group.add(knot);
    } else {
      const bud = new Mesh(new SphereGeometry(branchRadius(b, b.length) * 1.3, 10, 8), m.brass);
      bud.position.copy(v3(b.tip));
      group.add(bud);
    }
  }

  // 青銅の板 (すべて同じ厚さ。長さが音高を決める)
  const plates = new InstancedMesh(new BoxGeometry(1, 1, 1), m.plate, PLATES.length);
  plates.castShadow = true;
  plates.receiveShadow = true;
  const mat = new Matrix4();
  for (const plate of PLATES) plates.setMatrixAt(plate.index, plateMatrix(plate, 0, mat));
  group.add(plates);

  // 板を節の位置で支える腕 (枝から板の下を外へ伸び、2 か所の節にフェルトの台)
  const arms = new InstancedMesh(new CylinderGeometry(1, 1, 1, 6), m.darkBrass, PLATES.length);
  const pads = new InstancedMesh(new BoxGeometry(1, 1, 1), m.felt, PLATES.length * 2);
  for (const plate of PLATES) {
    const under = -(THICKNESS / 2 + 0.006 * plate.branch.scale);
    const inner = v3(along(plate.center, plate.radial, -plate.length / 2 - 0.035 * plate.branch.scale, plate.normal, under));
    const outer = v3(along(plate.center, plate.radial, plate.length * (0.5 - NODE), plate.normal, under));
    arms.setMatrixAt(plate.index, rodMatrix(inner, outer, 0.0045 * plate.branch.scale + 0.0015, mat));
    for (const [j, side] of [-1, 1].entries()) {
      const at = v3(along(plate.center, plate.radial, side * plate.length * (0.5 - NODE), plate.normal, under / 2 - 0.0005));
      const s = plate.branch.scale;
      pads.setMatrixAt(plate.index * 2 + j, mat.compose(at, new Quaternion().setFromRotationMatrix(
        new Matrix4().makeBasis(v3(plate.radial), v3(plate.normal), v3(cross(plate.radial, plate.normal)))),
      new Vector3(0.012 * s + 0.004, Math.abs(under), plate.width * 0.9)));
    }
  }
  arms.castShadow = true;
  group.add(arms, pads);

  // 槌: 鳴らす板にだけ付いている (引き線は枝の管の中を通る)
  const played = motion.lanes.filter((lane) => lane.strikes.length > 0);
  const hammerArms = new InstancedMesh(new CylinderGeometry(1, 1, 1, 6), m.steel, played.length);
  const heads = new InstancedMesh(new SphereGeometry(1, 12, 9), m.felt, played.length);
  const hinges = new InstancedMesh(new BoxGeometry(1, 1, 1), m.brass, played.length);
  for (const [i, lane] of played.entries()) {
    const p = lane.plate;
    const s = 0.02 * p.branch.scale + 0.006;
    hinges.setMatrixAt(i, mat.compose(v3(p.pivot), new Quaternion(), new Vector3(s, s, s)));
  }
  hammerArms.castShadow = true;
  heads.castShadow = true;
  group.add(hammerArms, heads, hinges);
  const strikeTimes = motion.lanes.map((lane) => lane.strikes.map((s) => s.time));

  return {
    group,
    update(t: number) {
      for (const [i, lane] of played.entries()) {
        const plate = lane.plate;
        const { phi } = hammerAt(lane, t);
        const head = v3(hammerHead(plate, phi));
        hammerArms.setMatrixAt(i, rodMatrix(v3(plate.pivot), head, 0.0028 * plate.branch.scale + 0.0012, mat));
        heads.setMatrixAt(i, mat.compose(head, new Quaternion(), new Vector3().setScalar(plate.headRadius)));
        // 打たれた板の揺れ: 響きと同じ減衰で、曲げ振動を見える速さに落として表す (節で支えたまま中央が動く)
        const k = lastIndexAtOrBefore(strikeTimes[plate.index], t);
        const strike = lane.strikes[k];
        const age = strike ? t - strike.time : Infinity;
        const tau = ringTime(plate.midi);
        const sway = age < tau * 3 ? -0.004 * plate.branch.scale * strike.strength * strike.note.velocity *
          Math.exp(-age / tau) * Math.abs(Math.sin(age * 40 / plate.length)) : 0;
        plates.setMatrixAt(plate.index, plateMatrix(plate, sway, mat));
      }
      hammerArms.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      plates.instanceMatrix.needsUpdate = true;
    },
  };
}
