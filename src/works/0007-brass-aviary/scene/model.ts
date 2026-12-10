import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, TubeGeometry,
  CatmullRomCurve3, Vector3, type Group,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const createMaterials = () => ({
  enamel: new MeshStandardMaterial({ color: 0x13554f, metalness: 0.25, roughness: 0.29 }),
  dark: new MeshStandardMaterial({ color: 0x122726, metalness: 0.20, roughness: 0.52 }),
  oak: new MeshStandardMaterial({ color: 0x6b371f, metalness: 0.04, roughness: 0.46 }),
  brass: new MeshStandardMaterial({ color: 0xd9aa5b, metalness: 0.82, roughness: 0.28 }),
  gold: new MeshStandardMaterial({ color: 0xefc987, metalness: 0.6, roughness: 0.36 }),
  copper: new MeshStandardMaterial({ color: 0xb36c42, metalness: 0.69, roughness: 0.33 }),
  iron: new MeshStandardMaterial({ color: 0x344340, metalness: 0.67, roughness: 0.37 }),
  felt: new MeshStandardMaterial({ color: 0xb94c31, roughness: 0.87 }),
  leather: new MeshStandardMaterial({ color: 0x6b2b25, roughness: 0.81 }),
  ivory: new MeshStandardMaterial({ color: 0xe4cfa0, roughness: 0.48 }),
  cavity: new MeshStandardMaterial({ color: 0x100c09, roughness: 0.94 }),
});
export type Materials = ReturnType<typeof createMaterials>;

/** 固定部品を材質ごとにまとめ、モバイルの draw call を抑える。 */
export class Parts {
  private readonly batches = new Map<MeshStandardMaterial, BufferGeometry[]>();

  piece(material: MeshStandardMaterial, geometry: BufferGeometry, x = 0, y = 0, z = 0) {
    const batch = this.batches.get(material) ?? [];
    batch.push(geometry.translate(x, y, z));
    this.batches.set(material, batch);
  }

  box(material: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
    this.piece(material, new BoxGeometry(w, h, d), x, y, z);
  }

  cylinder(material: MeshStandardMaterial, x: number, y: number, z: number, top: number, bottom: number, length: number,
    axis: 'y' | 'z' | 'x' = 'y', open = false) {
    const geo = new CylinderGeometry(top, bottom, length, 18, 1, open);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
    if (axis === 'x') geo.rotateZ(Math.PI / 2);
    this.piece(material, geo, x, y, z);
  }

  tube(material: MeshStandardMaterial, radius: number, points: readonly (readonly [number, number, number])[]) {
    const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
    this.piece(material, new TubeGeometry(curve, Math.max(12, points.length * 4), radius, 8, false));
  }

  attach(group: Group, shadows = true) {
    for (const [material, pieces] of this.batches) {
      const mesh = new Mesh(mergeGeometries(pieces), material);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      group.add(mesh);
      for (const piece of pieces) piece.dispose();
    }
  }
}
