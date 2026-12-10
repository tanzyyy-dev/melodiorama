import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Mesh, Shape, Vector3, type Group, type Material,
} from 'three';

export function box(group: Group, w: number, h: number, d: number, mat: Material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

export function cylinder(group: Group, radius: number, height: number, mat: Material,
  x = 0, y = 0, z = 0, sides = 20, axis: 'x' | 'y' | 'z' = 'y') {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, height, sides), mat);
  mesh.position.set(x, y, z);
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  group.add(mesh);
  return mesh;
}

export function board(w: number, h: number, depth: number, corner: number, bevel = 0.008) {
  const x = w / 2;
  const y = h / 2;
  const shape = new Shape();
  shape.moveTo(-x + corner, -y);
  shape.lineTo(x - corner, -y);
  shape.quadraticCurveTo(x, -y, x, -y + corner);
  shape.lineTo(x, y - corner);
  shape.quadraticCurveTo(x, y, x - corner, y);
  shape.lineTo(-x + corner, y);
  shape.quadraticCurveTo(-x, y, -x, y - corner);
  shape.lineTo(-x, -y + corner);
  shape.quadraticCurveTo(-x, -y, -x + corner, -y);
  const geometry = new ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6,
  });
  return geometry.translate(0, 0, -depth / 2);
}

export function link(mesh: Mesh, a: Vector3, b: Vector3) {
  const delta = b.clone().sub(a);
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.scale.y = delta.length();
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
}
