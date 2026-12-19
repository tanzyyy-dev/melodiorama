import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshPhongMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Section = [height: number, radius: number, back: number, toe: number];

// 高さごとに輪郭を取る。つま先をふくらませ、土踏まずで幅を絞る。
function last(rings: Section[]) {
  const vertices: number[] = [];
  const faces: number[] = [];
  const N = 36;
  rings.forEach(([y, rx, z0, z1], i) => {
    for (let j = 0; j < N; j++) {
      const theta = (j * 2 * Math.PI) / N;
      const u = Math.cos(theta);
      const z = z0 + (z1 - z0) * (0.5 + 0.5 * u);
      const ball = 1 + 0.18 * u + 0.2 * u * u - 0.12 * Math.exp(-12 * (u + 0.24) ** 2);
      vertices.push(rx * Math.sin(theta) * (y < 0.64 ? ball : 1), y, z);
      if (i > 0) {
        const a = (i - 1) * N + j;
        const b = (i - 1) * N + ((j + 1) % N);
        faces.push(a, b, a + N, b, b + N, a + N);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

export function brogue(lead: boolean) {
  const ink = 0x17101c,
    brass = 0xeebb64,
    cream = 0xffedd2;
  const leather = lead ? 0xc82142 : 0x008f94;
  const pieces: BufferGeometry[] = [];
  function add(shape: BufferGeometry, tint: number) {
    const g = shape.toNonIndexed();
    shape.dispose();
    g.deleteAttribute('uv');
    const c = new Color(tint);
    const rgb = new Float32Array(3 * g.getAttribute('position').count);
    for (let k = 0; k < rgb.length; k += 3) c.toArray(rgb, k);
    g.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    pieces.push(g);
  }
  function stud(x: number, y: number, z: number, r: number, color: number) {
    add(new SphereGeometry(r, 8, 6).translate(x, y, z), color);
  }
  function cord(a: Vector3, b: Vector3, r: number, color: number) {
    const v = b.clone().sub(a);
    const g = new CylinderGeometry(r, r, v.length(), 6);
    const mid = a.clone().lerp(b, 0.5);
    g.rotateZ(-Math.atan2(v.x, v.y));
    g.rotateX(Math.atan2(v.z, Math.hypot(v.x, v.y)));
    add(g.translate(mid.x, mid.y, mid.z), color);
  }
  add(
    last([
      [0, 0.01, -0.02, 0.02],
      [0, 0.41, -1, 1.19],
      [0.08, 0.47, -1.03, 1.23],
      [0.18, 0.47, -1.03, 1.23],
      [0.2, 0.44, -1, 1.2],
    ]),
    ink,
  );
  add(
    last([
      [0.07, 0.47, -1.04, 1.24],
      [0.1, 0.48, -1.04, 1.24],
      [0.12, 0.47, -1.04, 1.24],
    ]),
    brass,
  );
  add(
    last([
      [0.18, 0.45, -1, 1.2],
      [0.27, 0.46, -1.01, 1.2],
      [0.4, 0.45, -1, 1.16],
      [0.49, 0.43, -0.99, 1.07],
      [0.54, 0.41, -0.98, 0.92],
      [0.57, 0.4, -0.98, 0.73],
      [0.61, 0.38, -0.98, 0.54],
      [0.68, 0.38, -0.98, 0.37],
      [0.78, 0.38, -0.98, 0.24],
      [0.92, 0.386, -0.99, 0.09],
      [1.05, 0.4, -1, 0.02],
    ]),
    leather,
  );
  // クリーム色のスパッツと靴口。中は暗い革で底まで張る。
  add(
    last([
      [0.62, 0.399, -0.995, 0.53],
      [0.7, 0.416, -1.01, 0.37],
      [0.99, 0.42, -1.02, 0.08],
      [1.24, 0.4, -1.01, -0.015],
      [1.46, 0.45, -1.055, 0.02],
    ]),
    cream,
  );
  add(
    last([
      [1.37, 0.438, -1.05, 0.02],
      [1.43, 0.465, -1.07, 0.04],
      [1.48, 0.46, -1.07, 0.04],
      [1.51, 0.395, -1, 0.0],
    ]),
    leather,
  );
  add(
    last([
      [1.49, 0.44, -1.055, 0.03],
      [1.52, 0.428, -1.04, 0.005],
      [1.52, 0.391, -1, -0.03],
    ]),
    brass,
  );
  add(
    last([
      [1.52, 0.392, -1, -0.03],
      [1.26, 0.33, -0.95, -0.1],
      [1.12, 0.002, -0.52, -0.51],
    ]),
    ink,
  );
  for (const [i, y] of [0.73, 0.86, 0.99, 1.12, 1.25].entries()) {
    const z = [0.31, 0.173, 0.075, 0.02, -0.003][i];
    for (const x of [-0.17, 0.17]) stud(x, y, z - 0.033, 0.053, brass);
    if (i > 0) {
      const back = [0.31, 0.173, 0.075, 0.02][i - 1];
      for (const k of [-1, 1])
        cord(new Vector3(-0.17 * k, y - 0.13, back), new Vector3(0.17 * k, y, z), 0.023, ink);
    }
  }
  for (let i = -4; i <= 4; i++) {
    stud(0.073 * i, 0.577 - 0.005 * i * i, 0.75 + 0.086 * Math.abs(i / 4), 0.022, brass);
  }
  const combined = mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  return new Mesh(combined, new MeshPhongMaterial({ vertexColors: true, specular: 0x473537, shininess: 62 }));
}
