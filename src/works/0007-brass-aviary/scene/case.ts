import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, Object3D } from 'three';
import { VALVE_STROKE, valveTravel, type Pipe } from '../organ';
import { Parts, type Materials } from './model';

export function buildCase(pipes: readonly Pipe[], m: Materials) {
  const group = new Group();
  const parts = new Parts();
  // エナメルを張った鋳鉄の架台。正面下部はふいごの点検口。
  parts.box(m.dark, 0, 0.10, 0, 3.69, 0.18, 1.75);
  parts.box(m.enamel, 0, 0.205, 0, 3.62, 0.096, 1.68);
  parts.box(m.brass, 0, 0.248, 0, 3.56, 0.013, 1.65);
  parts.box(m.dark, 0, 0.72, -0.70, 3.49, 1.15, 0.16);
  for (const side of [-1, 1]) {
    const x = side * 1.70;
    parts.box(m.enamel, x, 0.73, 0.06, 0.24, 1.12, 1.49);
    parts.box(m.oak, x, 0.72, 0.82, 0.175, 0.92, 0.035);
    for (const edge of [-0.063, 0.063]) parts.box(m.gold, x + edge, 0.72, 0.843, 0.013, 0.91, 0.014);
    for (const y of [0.33, 1.12]) parts.cylinder(m.brass, x, y, 0.85, 0.029, 0.029, 0.019, 'z');
    parts.box(m.oak, side * 1.48, 2.05, -0.65, 0.14, 1.72, 0.14);
    parts.box(m.brass, side * 1.48, 2.05, -0.568, 0.015, 1.68, 0.016);
    parts.cylinder(m.brass, side * 1.48, 2.916, -0.65, 0.072, 0.083, 0.039);
    parts.cylinder(m.enamel, side * 1.48, 2.962, -0.65, 0.042, 0.070, 0.056);
  }

  // 低音列を囲う曲木のクラウン。真鍮の内縁とリブの奥に音管を置く。
  const arch = (width: number, y: number, rise: number, z: number) =>
    Array.from({ length: 25 }, (_, i) => {
      const theta = Math.PI * i / 24;
      return [width * Math.cos(theta), y + rise * Math.sin(theta), z] as const;
    });
  parts.tube(m.oak, 0.068, arch(1.48, 2.77, 0.64, -0.66));
  parts.tube(m.enamel, 0.042, arch(1.45, 2.79, 0.67, -0.615));
  parts.tube(m.brass, 0.012, arch(1.39, 2.78, 0.62, -0.603));
  for (let i = -12; i <= 12; i++) {
    const x = i * 0.109;
    const top = 2.74 + 0.63 * Math.sqrt(1 - (x / 1.45) ** 2);
    parts.box(m.dark, x, (top + 1.84) / 2, -0.71, 0.034, top - 1.84, 0.07);
  }
  parts.cylinder(m.brass, 0, 3.44, -0.64, 0.082, 0.082, 0.06, 'z');
  parts.cylinder(m.enamel, 0, 3.44, -0.598, 0.060, 0.060, 0.03, 'z');
  for (const direction of [-1, 1]) {
    for (let feather = 0; feather < 3; feather++) {
      const spread = 0.15 + feather * 0.055;
      parts.tube(m.gold, 0.009, [[0, 3.418, -0.568], [direction * spread * 0.53, 3.464 - feather * 0.034, -0.567],
        [direction * spread, 3.456 - feather * 0.039, -0.577]]);
    }
  }

  for (const stopped of [true, false]) {
    const rank = pipes.filter((pipe) => pipe.stopped === stopped);
    const { y, z } = rank[0];
    const width = 2 * Math.max(...rank.map((pipe) => Math.abs(pipe.x))) + 0.22;
    parts.box(m.enamel, 0, y - 0.195, z - 0.01, width, 0.27, 0.27);
    parts.box(m.dark, 0, y - 0.184, z + 0.13, width - 0.12, 0.13, 0.025);
    for (const dy of [0.067, 0.316]) {
      parts.box(m.oak, 0, y - dy, z + 0.015, width + 0.13, 0.055, 0.38);
      parts.box(m.brass, 0, y - dy + 0.022, z + 0.21, width + 0.095, 0.014, 0.019);
    }
    for (const side of [-1, 1]) {
      parts.box(m.oak, (width + 0.03) * side / 2, y - 0.2, z + 0.015, 0.086, 0.29, 0.37);
    }
  }
  for (const [x, y, z, radius] of [[-1.48, 1.49, 0.47, 0.049], [1.46, 2.06, -0.30, 0.054]]) {
    const direction = Math.sign(x);
    parts.tube(m.copper, radius, [
      [x * 0.72, 0.46, -0.49], [x, 0.47, -0.47], [x + direction * 0.11, 0.61, -0.37],
      [x + direction * 0.11, y - 0.49, z - 0.17], [x + direction * 0.07, y - 0.25, z - 0.08], [x - direction * 0.16, y - 0.20, z],
    ]);
  }

  for (const pipe of pipes) {
    const { x, y, z, radius: r, length, stopped } = pipe;
    const body = stopped ? m.brass : m.enamel;
    // パイプの足、横から見える唄口、気柱、整音用のスリーブ。
    parts.cylinder(m.copper, x, y - 0.056, z, r * 0.79, r * 0.39, 0.10);
    parts.cylinder(m.gold, x, y - 0.009, z, r * 1.04, r * 0.96, 0.022);
    const mouth = Math.min(0.035, r * 0.86);
    const gap = Math.PI * 0.52;
    parts.piece(body, new CylinderGeometry(r, r, mouth, 20, 1, true, gap / 2, 2 * Math.PI - gap), x, y + mouth / 2, z);
    parts.box(m.cavity, x, y + mouth / 2, z + r * 0.25, r * 1.28, mouth, 0.012);
    parts.cylinder(body, x, y + (length + mouth) / 2, z, r, r, length - mouth, 'y', true);
    parts.cylinder(m.gold, x, y + mouth + 0.005, z, r * 1.05, r * 1.05, 0.012, 'y', true);
    parts.cylinder(m.brass, x, y + length - 0.013, z, r * 1.12, r * 1.12, 0.025, 'y', true);
    if (stopped) {
      parts.cylinder(m.copper, x, y + length - 0.004, z, r * 1.04, r * 1.04, 0.014);
      parts.cylinder(m.brass, x, y + length + 0.012, z, r * 0.31, r * 0.65, 0.025);
    } else {
      // 管内を斜め上から覗いたときに奥が見えるよう、内壁と暗い足の面を作る。
      const wall = new CylinderGeometry(r * 0.99, r * 0.99, length - mouth, 18, 1, true);
      wall.scale(-1, 1, 1);
      parts.piece(m.iron, wall, x, y + (length + mouth) / 2, z);
      parts.cylinder(m.cavity, x, y + mouth, z, r * 0.99, r * 0.99, 0.005);
    }
    parts.cylinder(m.iron, x, y - 0.186, z + 0.155, 0.029, 0.029, 0.045, 'z');
    parts.cylinder(m.brass, x, y - 0.186, z + 0.173, 0.024, 0.024, 0.011, 'z', true);
    parts.box(m.gold, x, y - 0.241, z + 0.146, 0.038, 0.014, 0.006);
  }
  parts.attach(group);

  const stems = new InstancedMesh(new CylinderGeometry(0.010, 0.010, 0.115, 10).rotateX(Math.PI / 2), m.brass, pipes.length);
  const rings = new InstancedMesh(new CylinderGeometry(0.025, 0.025, 0.028, 16).rotateX(Math.PI / 2), m.felt, pipes.length);
  const tips = new InstancedMesh(new BoxGeometry(0.053, 0.046, 0.023), m.gold, pipes.length);
  const transform = new Object3D();
  group.add(stems, rings, tips);
  for (const mesh of [stems, rings, tips]) mesh.frustumCulled = false;

  return {
    group,
    update(t: number) {
      for (const [index, pipe] of pipes.entries()) {
        const travel = valveTravel(pipe, t);
        const stroke = VALVE_STROKE * travel;
        const y = pipe.y - 0.186;
        const front = pipe.z + 0.185 + stroke;
        for (const [mesh, offset] of [[stems, -0.06], [rings, -0.022], [tips, 0]] as const) {
          transform.position.set(pipe.x, y, front + offset);
          transform.updateMatrix();
          mesh.setMatrixAt(index, transform.matrix);
        }
      }
      for (const mesh of [stems, rings, tips]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
