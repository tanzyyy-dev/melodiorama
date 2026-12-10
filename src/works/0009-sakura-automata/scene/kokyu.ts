import {
  BufferGeometry, CatmullRomCurve3, CylinderGeometry, Float32BufferAttribute, Group, Line,
  LineBasicMaterial, Mesh, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import {
  BOWED_X, BOW_RADIUS, BOW_Y, BRIDGE_Y, CRANK_X, CRANK_Y, CRANK_Z, NUT_Y, PIVOT_Z,
  stringAt, type buildPlan,
} from '../motion';
import { board, box, cylinder, link } from './geometry';
import type { Materials } from './materials';

const STRING_SEGMENTS = 20;
const BOW_HALF = 0.87;

export function buildKokyu(m: Materials, plan: ReturnType<typeof buildPlan>) {
  const group = new Group();
  const pivot = new Group();
  pivot.position.set(BOWED_X, 0, PIVOT_Z);
  group.add(pivot);

  const sides = new Mesh(board(0.55, 0.64, 0.232, 0.115, 0.018), m.rosewood);
  sides.position.set(0, 0.62, -0.071);
  sides.castShadow = true;
  pivot.add(sides);
  const lining = new Mesh(board(0.518, 0.604, 0.030, 0.092), m.lacquer);
  lining.position.set(0, 0.62, 0.052);
  pivot.add(lining);
  const skin = new Mesh(board(0.486, 0.572, 0.016, 0.084), m.skin);
  skin.position.set(0, 0.62, 0.072);
  skin.receiveShadow = true;
  pivot.add(skin);
  const tail = new Mesh(board(0.102, 0.112, 0.025, 0.022), m.felt);
  tail.position.set(0, 0.393, 0.090);
  pivot.add(tail);

  box(pivot, 0.108, 1.67, 0.128, m.rosewood, 0, 1.72, -0.059);
  box(pivot, 0.108, 1.66, 0.023, m.lacquer, 0, 1.72, 0.006);
  box(pivot, 0.105, 0.015, 0.046, m.ivory, 0, NUT_Y, 0.037);
  box(pivot, 0.126, 0.026, 0.028, m.maple, 0, BRIDGE_Y - 0.014, 0.094);
  for (let i = 0; i < 3; i++) {
    const endpoint = stringAt(i, BRIDGE_Y);
    const seat = new Mesh(new SphereGeometry(0.012, 10, 8), m.ivory);
    seat.position.set(endpoint.x, endpoint.y - 0.012, endpoint.z - 0.003);
    pivot.add(seat);
  }
  const scroll = new Mesh(board(0.124, 0.278, 0.139, 0.048, 0.012), m.rosewood);
  scroll.position.set(0, 2.68, -0.099);
  scroll.rotation.x = -0.16;
  pivot.add(scroll);
  for (let i = 0; i < 3; i++) {
    const side = i === 1 ? 1 : -1;
    const y = 2.60 + 0.073 * i;
    cylinder(pivot, 0.018, 0.149, m.lacquer, side * 0.103, y, -0.097, 12, 'x');
    cylinder(pivot, 0.028, 0.060, m.rosewood, side * 0.171, y, -0.097, 6, 'x');
    cylinder(pivot, 0.016, 0.015, m.brass, side * 0.202, y, -0.097, 12, 'x');
  }
  cylinder(pivot, 0.036, 0.31, m.lacquer, 0, 0.175, 0);
  cylinder(group, 0.095, 0.135, m.brass, BOWED_X, 0.010, PIVOT_Z, 20);
  cylinder(group, 0.113, 0.027, m.lacquer, BOWED_X, 0.064, PIVOT_Z, 20);

  const railX = 0.134;
  for (const z of [-0.099, -0.018]) cylinder(pivot, 0.012, 1.62, m.brass, railX, 1.73, z, 12);
  for (const y of [0.94, 2.52]) box(pivot, 0.205, 0.057, 0.112, m.iron, 0.048, y, -0.061);
  const screw = new Group();
  screw.position.set(railX + 0.037, 0.91, -0.055);
  cylinder(screw, 0.009, 1.61, m.iron, 0, 0.81, 0, 10);
  const thread = Array.from({ length: 181 }, (_, i) => {
    const a = i * Math.PI / 3;
    return new Vector3(Math.cos(a) * 0.011, i * 1.60 / 180, Math.sin(a) * 0.011);
  });
  screw.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(thread), 180, 0.0027, 4, false), m.brass));
  pivot.add(screw);

  const carriage = new Group();
  pivot.add(carriage);
  box(carriage, 0.089, 0.078, 0.139, m.iron, railX, 0, -0.044);
  cylinder(carriage, 0.020, 0.083, m.brass, railX, 0, 0.030, 12);
  const lever = new Mesh(new CylinderGeometry(0.012, 0.016, 1, 9), m.brass);
  carriage.add(lever);
  const pad = new Mesh(new SphereGeometry(0.022, 16, 8), m.ivory);
  pad.scale.set(1, 0.75, 0.78);
  carriage.add(pad);
  const bed = new Mesh(new SphereGeometry(0.019, 12, 8), m.rosewood);
  carriage.add(bed);
  const fork = new Mesh(new CylinderGeometry(0.008, 0.010, 1, 8), m.iron);
  carriage.add(fork);

  const silk = new LineBasicMaterial({ color: 0xffe1ac });
  const strings = [0, 1, 2].map((i) => {
    const array = new Float32BufferAttribute(new Float32Array((STRING_SEGMENTS + 1) * 3), 3);
    const line = new Line(new BufferGeometry().setAttribute('position', array), silk);
    line.frustumCulled = false;
    pivot.add(line);
    const from = stringAt(i, BRIDGE_Y);
    box(pivot, 0.003, 0.003, 0.003, m.ivory, from.x, from.y, from.z);
    return array;
  });

  const bow = new Group();
  const profile = [
    [-BOW_HALF, 0.012, 0.001], [-0.66, 0.030, 0.058], [-0.32, 0.043, 0.123],
    [0.08, 0.047, 0.141], [0.53, 0.024, 0.103], [BOW_HALF, 0.011, 0.008],
  ];
  const curve = new CatmullRomCurve3(profile.map(([x, y, z]) => new Vector3(x, y, z)));
  const wand = new Mesh(new TubeGeometry(curve, 32, 0.022, 10, false), m.rosewood);
  wand.castShadow = true;
  bow.add(wand);
  const hair = cylinder(bow, 0.0068, BOW_HALF * 2, m.ivory, 0, 0, 0, 8, 'x');
  hair.scale.z = 0.70;
  for (const side of [-1, 1]) {
    box(bow, 0.057, 0.062, 0.053, m.lacquer, side * BOW_HALF, 0.006, 0.015);
    box(bow, 0.022, 0.066, 0.060, m.brass, side * (BOW_HALF - 0.02), 0.006, 0.015);
  }
  group.add(bow);
  const arm = new Mesh(new CylinderGeometry(0.020, 0.026, 1, 10), m.iron);
  const clamp = new Mesh(new SphereGeometry(0.034, 12, 8), m.brass);
  group.add(arm, clamp);

  return {
    group,
    update(t: number) {
      const b = plan.bowAt(t);
      const f = plan.fingerAt(t);
      pivot.rotation.y = f.angle;
      carriage.position.y = f.y;
      screw.rotation.y = 2 * Math.PI * (f.y - 0.91) / (1.60 / 30);
      const z = f.z + f.clearance + 0.017;
      pad.position.set(f.x, 0, z);
      bed.position.set(f.x, 0, f.z - 0.023);
      link(fork, new Vector3(railX, 0, -0.055), bed.position);
      link(lever, new Vector3(railX, 0, 0.013), pad.position);
      bow.position.set(BOWED_X + b.slide, BOW_Y, PIVOT_Z + BOW_RADIUS + b.gap);
      const grip = new Vector3(bow.position.x - BOW_HALF, BOW_Y, bow.position.z + 0.011);
      clamp.position.copy(grip);
      link(arm, new Vector3(CRANK_X + b.slide, CRANK_Y + 0.376, CRANK_Z + 0.061), grip);

      for (const [i, positions] of strings.entries()) {
        for (let j = 0; j <= STRING_SEGMENTS; j++) {
          const y = 0.39 + (NUT_Y - 0.39) * j / STRING_SEGMENTS;
          const p = stringAt(i, Math.max(y, BRIDGE_Y));
          const tailward = Math.max(0, (BRIDGE_Y - y) / (BRIDGE_Y - 0.39));
          let z = p.z * (1 - tailward * 0.24);
          if (i === f.string && f.last) {
            const age = t - f.last.time;
            const extent = Math.max(1e-6, f.y - BRIDGE_Y);
            const u = (y - BRIDGE_Y) / extent;
            if (u > 0 && u < 1) z += Math.sin(Math.PI * u) * 0.0036 * b.pressure *
              Math.sin(age * 2 * Math.PI * 18);
          }
          positions.setXYZ(j, p.x * (1 - tailward * 0.40), y, z);
        }
        positions.needsUpdate = true;
      }
    },
  };
}
