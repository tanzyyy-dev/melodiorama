import {
  BoxGeometry, CylinderGeometry, EdgesGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh,
  LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, OctahedronGeometry, Object3D, Path, Shape,
  TetrahedronGeometry, TorusGeometry, Vector3,
} from 'three';
import { CORE_RADIUS } from '../layout';
import type { FrameMotion } from '../motion';

const UP = new Vector3(0, 1, 0);

function girdle(outer: number, inner: number, n: number) {
  const a = new Shape();
  const b = new Path();
  for (let i = 0; i < n; i++) {
    const angle = i * 2 * Math.PI / n;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    if (i === 0) {
      a.moveTo(outer * x, outer * y);
      b.moveTo(inner * x, -inner * y);
    } else {
      a.lineTo(outer * x, outer * y);
      b.lineTo(inner * x, -inner * y);
    }
  }
  a.closePath();
  b.closePath();
  a.holes.push(b);
  return new ExtrudeGeometry(a, { depth: 0.063, bevelEnabled: true, bevelSize: 0.013, bevelThickness: 0.010, bevelSegments: 1 })
    .translate(0, 0, -0.032);
}

function makeCage(polyhedron: TetrahedronGeometry | OctahedronGeometry, material: MeshStandardMaterial, radius: number) {
  const group = new Group();
  const geometry = new EdgesGeometry(polyhedron);
  const coordinates = geometry.getAttribute('position');
  const cable = new CylinderGeometry(radius, radius, 1, 7);
  const members = new InstancedMesh(cable, material, coordinates.count / 2);
  const member = new Object3D();
  const from = new Vector3();
  const to = new Vector3();
  const offset = new Vector3();
  for (let i = 0; i < coordinates.count; i += 2) {
    from.fromBufferAttribute(coordinates, i);
    to.fromBufferAttribute(coordinates, i + 1);
    offset.subVectors(to, from);
    member.scale.y = offset.length();
    member.position.copy(from).lerp(to, 0.5);
    member.quaternion.setFromUnitVectors(UP, offset.normalize());
    member.updateMatrix();
    members.setMatrixAt(i / 2, member.matrix);
  }
  group.add(members);
  geometry.dispose();
  polyhedron.dispose();
  return group;
}

export function buildEngine() {
  const group = new Group();
  const copper = new MeshStandardMaterial({ color: 0xca8657, metalness: 0.77, roughness: 0.32 });
  const gold = new MeshStandardMaterial({ color: 0xe5b284, metalness: 0.68, roughness: 0.26 });
  const iron = new MeshStandardMaterial({ color: 0x353047, metalness: 0.51, roughness: 0.39 });
  const inset = new MeshStandardMaterial({ color: 0x817697, metalness: 0.29, roughness: 0.31 });
  const rings = [2.15, 2.36, 2.57].map((radius, index) => {
    const ring = new Group();
    ring.add(new Mesh(girdle(radius, radius - 0.067, 12), index === 1 ? iron : copper));
    const seam = new Mesh(girdle(radius - 0.078, radius - 0.093, 12), gold);
    seam.position.z = 0.025;
    ring.add(seam);
    const pins = new InstancedMesh(new BoxGeometry(0.012, 0.051, 0.014), gold, 24);
    const mounts = new InstancedMesh(new BoxGeometry(0.12, 0.078, 0.102), iron, 12);
    const mount = new Object3D();
    const pin = new Object3D();
    for (let j = 0; j < 12; j++) {
      const a = j * Math.PI / 6;
      mount.position.set((radius - 0.038) * Math.cos(a), (radius - 0.038) * Math.sin(a), 0);
      mount.rotation.z = a - Math.PI / 2;
      mount.updateMatrix();
      mounts.setMatrixAt(j, mount.matrix);
      for (const side of [-1, 1]) {
        pin.position.copy(mount.position);
        pin.position.setZ(0.055);
        pin.position.addScaledVector(new Vector3(-Math.sin(a), Math.cos(a), 0), 0.032 * side);
        pin.rotation.z = mount.rotation.z;
        pin.updateMatrix();
        pins.setMatrixAt(j * 2 + (side + 1) / 2, pin.matrix);
      }
    }
    ring.add(pins, mounts);
    group.add(ring);
    return ring;
  });

  const shell = makeCage(new OctahedronGeometry(CORE_RADIUS * 0.93), copper, 0.018);
  group.add(shell);
  const inside = new Group();
  const first = makeCage(new TetrahedronGeometry(1.09), gold, 0.019);
  const second = makeCage(new TetrahedronGeometry(1.09), copper, 0.021);
  second.rotation.y = Math.PI;
  inside.add(first, second);
  const seed = new Mesh(new IcosahedronGeometry(0.52, 0), inset);
  const seedTrim = new LineSegments(new EdgesGeometry(seed.geometry), new LineBasicMaterial({ color: 0xdda986 }));
  seed.add(seedTrim);
  inside.add(seed);
  group.add(inside);
  const centralBrace = new Mesh(new TorusGeometry(0.76, 0.015, 9, 48), gold);
  centralBrace.rotation.x = Math.PI / 2;
  group.add(centralBrace);

  return {
    group,
    update(frame: FrameMotion) {
      const { expansion: spread, unlock, strain } = frame;
      rings[0].rotation.set(0.36 + 0.60 * unlock - spread * 0.40, -0.46 - strain * 0.36, 0.09 + spread * 0.55);
      rings[1].rotation.set(0.70 + spread * 0.44, 0.72 - unlock * 0.49, -0.63 - spread * 0.69);
      rings[2].rotation.set(0.25 + spread * 0.68, -0.17 + 0.56 * unlock, 0.42 + strain * 0.40);
      for (const [i, ring] of rings.entries()) ring.scale.setScalar(1 + spread * (0.15 + 0.09 * i));
      shell.rotation.y = -(unlock * 0.11) + 0.16 * spread;
      inside.rotation.set(spread * 0.38, strain * 0.46 + spread * 0.58, spread * 0.32);
      first.scale.setScalar(1 + spread * 0.39);
      second.scale.setScalar(1 + spread * 0.63);
      seed.scale.setScalar(1 + spread * 0.17);
      centralBrace.scale.setScalar(1 + spread * 0.55);
    },
  };
}
