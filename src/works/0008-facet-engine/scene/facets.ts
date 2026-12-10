import {
  Color, CylinderGeometry, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, MeshStandardMaterial,
  Object3D, Quaternion, Shape, Vector3,
} from 'three';
import { TILE_EDGE, type Facet } from '../layout';
import { separation, type FrameMotion, type Motion } from '../motion';

const COVER_DEPTH = 0.067;
const UP = new Vector3(0, 1, 0);

function triangle(edge: number, thickness: number, bevel: number) {
  const altitude = edge * Math.sqrt(3) / 2;
  const shape = new Shape();
  shape.moveTo(-edge / 2, -altitude / 3);
  shape.lineTo(edge / 2, -altitude / 3);
  shape.lineTo(0, altitude * 2 / 3);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelSegments: 1,
    bevelSize: bevel, bevelThickness: bevel,
  });
}

function instances(geometry: ExtrudeGeometry | CylinderGeometry, material: MeshStandardMaterial, count: number) {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

export function buildFacets(facets: readonly Facet[], motion: Motion) {
  const group = new Group();
  const counts = facets.length;
  const brass = new MeshStandardMaterial({ color: 0xbb8958, metalness: 0.73, roughness: 0.31 });
  const crystal = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.29, roughness: 0.36 });
  const enamel = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.36, roughness: 0.35 });
  const keyMat = new MeshStandardMaterial({ color: 0xffdc9f, metalness: 0.47, roughness: 0.23 });
  const conductor = new MeshStandardMaterial({ color: 0x846752, metalness: 0.28, roughness: 0.43 });
  const frames = instances(triangle(TILE_EDGE * 0.91, 0.080, 0.013), brass, counts);
  const covers = instances(triangle(TILE_EDGE * 0.795, 0.038, 0.008), crystal, counts);
  const inlays = instances(triangle(TILE_EDGE * 0.36, 0.014, 0.004), enamel, counts);
  const keys = instances(new CylinderGeometry(0.059, 0.007, 0.142, 3).rotateX(Math.PI / 2), keyMat, counts);
  const joins = instances(new CylinderGeometry(0.006, 0.010, 1, 5), conductor, counts);
  frames.castShadow = true;
  covers.receiveShadow = true;
  group.add(joins, frames, covers, inlays, keys);

  const palette = [0x5a5788, 0x7970a1, 0xa18abb, 0x5f6497, 0x4c416e, 0x6d5376, 0x625484, 0x826484].map((color) => new Color(color));
  const matte = [new Color(0x8e80a7), new Color(0xb68894), new Color(0xf0bc9c)];
  const active = [0x61bfb4, 0xff8d67, 0xd2a4ff, 0x69cbbf, 0xca82b5, 0x97679d, 0xffba86, 0x8f91c7].map((c) => new Color(c));
  const gleam = new Color(0xffe8b3);
  const body = new Object3D();
  const shell = new Object3D();
  const hinge = new Quaternion();
  const position = new Vector3();
  const normal = new Vector3();
  const base = new Vector3();
  const edge = new Vector3();
  const conductorVector = new Vector3();
  const axis = new Vector3();
  const color = new Color();

  function update(t: number, frame: FrameMotion) {
    for (const tile of facets) {
      const contact = motion.getContact(tile, t);
      const ripple = motion.ripple(tile, t);
      const s = separation(frame, contact.impulse, ripple);
      // 各面の中心から扇状に開く。局所の波が通った小片はさらに傾く。
      axis.set(1, 0.32 * tile.spin, 0.18).normalize();
      hinge.setFromAxisAngle(axis, tile.spin * (frame.expansion * 0.52 + ripple * 0.74));
      body.quaternion.copy(tile.orientation).multiply(hinge);
      normal.set(0, 0, 1).applyQuaternion(body.quaternion);
      position.copy(tile.center).multiplyScalar(1 + frame.expansion * 0.30)
        .addScaledVector(tile.normal, s)
        .addScaledVector(tile.spread, frame.expansion * 1.22 + ripple * 0.34);
      body.scale.setScalar(1);
      body.position.copy(position);
      body.updateMatrix();
      frames.setMatrixAt(tile.id, body.matrix);

      body.position.copy(position).addScaledVector(normal, COVER_DEPTH);
      body.updateMatrix();
      covers.setMatrixAt(tile.id, body.matrix);
      const energized = Math.max(contact.impulse * 0.94, ripple * 0.76);
      color.copy(palette[tile.face]).lerp(active[tile.face], Math.min(1, frame.expansion * 0.53 + energized * 0.86));
      covers.setColorAt(tile.id, color);

      body.position.addScaledVector(normal, 0.043);
      body.updateMatrix();
      inlays.setMatrixAt(tile.id, body.matrix);
      inlays.setColorAt(tile.id, color.copy(matte[tile.id % matte.length]).lerp(gleam, energized));

      // 発音子の先端が象嵌に触れ、板が扇の外へ倒れる。
      body.position.addScaledVector(normal, 0.089 + contact.gap);
      body.scale.setScalar(tile.midi === undefined ? 0 : contact.key);
      body.updateMatrix();
      keys.setMatrixAt(tile.id, body.matrix);

      base.copy(tile.center).multiplyScalar(0.78);
      edge.copy(position).addScaledVector(normal, -0.013);
      conductorVector.subVectors(edge, base);
      const length = conductorVector.length();
      shell.quaternion.setFromUnitVectors(UP, conductorVector.multiplyScalar(1 / length));
      const visible = Math.min(1, frame.expansion * 0.58 + ripple * 1.18);
      shell.position.copy(edge).lerp(base, visible * 0.5);
      shell.scale.set(visible, length * visible, visible);
      shell.updateMatrix();
      joins.setMatrixAt(tile.id, shell.matrix);
    }
    for (const mesh of [frames, covers, inlays, keys, joins]) mesh.instanceMatrix.needsUpdate = true;
    covers.instanceColor!.needsUpdate = true;
    inlays.instanceColor!.needsUpdate = true;
    group.rotation.y = (frame.unlock * -0.11) + 0.16 * frame.expansion;
  }

  return { group, update };
}
