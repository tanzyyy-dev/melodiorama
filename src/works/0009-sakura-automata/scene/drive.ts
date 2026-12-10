import {
  CatmullRomCurve3, CircleGeometry, ExtrudeGeometry, Group, Mesh, Shape, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import {
  CRANK_RADIUS, CRANK_X, CRANK_Y, CRANK_Z, START_TIME, type buildPlan,
} from '../motion';
import { smoothstep } from '../../../core/math';
import { board, box, cylinder } from './geometry';
import type { Materials } from './materials';

function cog(radius: number, teeth: number) {
  const shape = new Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const angle = 2 * Math.PI * i / (teeth * 4);
    const r = radius * (i % 4 === 1 || i % 4 === 2 ? 1 : 0.91);
    const x = r * Math.cos(angle);
    const y = r * Math.sin(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.032, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 });
}

function crest(group: Group, m: Materials, x: number, y: number, z: number) {
  const flower = new Group();
  flower.position.set(x, y, z);
  for (let i = 0; i < 5; i++) {
    const theta = i * Math.PI * 2 / 5;
    const petal = new Mesh(new CircleGeometry(0.035, 10), m.brass);
    petal.scale.set(0.64, 1, 1);
    petal.rotation.z = -theta;
    petal.position.set(Math.sin(theta) * 0.038, Math.cos(theta) * 0.038, 0);
    flower.add(petal);
  }
  cylinder(flower, 0.017, 0.013, m.rim, 0, 0, 0.002, 12, 'z');
  group.add(flower);
}

export function buildDrive(m: Materials, plan: ReturnType<typeof buildPlan>) {
  const group = new Group();
  const pedestal = new Mesh(board(3.61, 2.81, 0.10, 0.18, 0.018), m.lacquer);
  pedestal.rotation.x = -Math.PI / 2;
  pedestal.position.set(0, -0.332, 0.04);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);
  const runner = new Mesh(board(3.57, 2.78, 0.036, 0.16, 0.009), m.rim);
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(0, -0.261, 0.04);
  group.add(runner);
  box(group, 3.50, 0.016, 0.035, m.brass, 0, -0.237, 1.405);
  const top = new Mesh(board(3.42, 1.76, 0.069, 0.12, 0.013), m.cedar);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, -0.035, -0.37);
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);
  box(group, 1.58, 0.061, 1.02, m.cedar, 0.932, -0.04, 0.974);
  for (const [x, z] of [[-1.54, -1.06], [1.57, -1.06], [-1.54, 1.09], [1.57, 1.09]]) {
    box(group, 0.25, 0.16, 0.29, m.lacquer, x, -0.449, z);
    box(group, 0.27, 0.025, 0.31, m.brass, x, -0.404, z);
  }
  for (const x of [-1.70, -0.08, 1.63]) {
    box(group, 0.11, 0.26, 0.13, m.rim, x, -0.118, 1.28);
    box(group, 0.135, 0.033, 0.151, m.maple, x, 0.008, 1.28);
  }
  box(group, 0.72, 0.193, 0.107, m.lacquer, 0.65, -0.114, 1.29);
  crest(group, m, 0.65, -0.112, 1.358);

  // 案内棒の上を、クランクピンを受ける縦溝の枠が左右に滑る。
  for (const y of [CRANK_Y + 0.376, CRANK_Y - 0.335]) {
    cylinder(group, 0.014, 1.24, m.brass, CRANK_X, y, CRANK_Z + 0.049, 12, 'x');
  }
  for (const x of [-1.73, -0.55]) {
    box(group, 0.062, 0.771, 0.073, m.iron, x, 0.198, CRANK_Z + 0.041);
    box(group, 0.119, 0.037, 0.108, m.brass, x, 0.582, CRANK_Z + 0.049);
  }
  const yoke = new Group();
  for (const r of [-0.038, 0.038]) {
    box(yoke, 0.021, 0.66, 0.030, m.brass, r, 0, 0);
  }
  box(yoke, 0.165, 0.064, 0.094, m.iron, 0, 0.376, 0);
  box(yoke, 0.151, 0.048, 0.091, m.iron, 0, -0.335, 0);
  group.add(yoke);

  const crank = new Group();
  crank.position.set(CRANK_X, CRANK_Y, CRANK_Z);
  crank.add(new Mesh(new TorusGeometry(0.329, 0.029, 9, 48), m.rosewood));
  const flange = new Mesh(new TorusGeometry(0.328, 0.008, 7, 48), m.brass);
  flange.position.z = 0.028;
  crank.add(flange);
  cylinder(crank, 0.083, 0.071, m.brass, 0, 0, 0.005, 18, 'z');
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const spoke = box(crank, 0.22, 0.052, 0.039, m.maple, Math.cos(a) * 0.190, Math.sin(a) * 0.190, 0);
    spoke.rotation.z = a;
  }
  cylinder(crank, 0.022, 0.088, m.ivory, CRANK_RADIUS, 0, 0.045, 14, 'z');
  group.add(crank);

  const spring = new Group();
  spring.position.set(-0.78, 0.066, 0.45);
  cylinder(spring, 0.193, 0.176, m.rosewood, 0, 0, 0, 30, 'z');
  const springCog = new Mesh(cog(0.204, 25), m.brass);
  springCog.position.z = 0.092;
  spring.add(springCog);
  cylinder(spring, 0.035, 0.198, m.iron, 0, 0, 0.10, 12, 'z');
  const key = new Group();
  key.position.z = 0.193;
  box(key, 0.20, 0.031, 0.038, m.brass);
  for (const x of [-0.10, 0.10]) cylinder(key, 0.033, 0.030, m.lacquer, x, 0, 0, 12, 'z');
  spring.add(key);
  group.add(spring);

  // 香箱からクラッチへは革ベルトを通す。クランクはクラッチの先の同軸。
  const inputX = spring.position.x;
  const inputY = spring.position.y;
  const beltZ = 0.581;
  const radius = 0.10;
  const direction = Math.atan2(CRANK_Y - inputY, CRANK_X - inputX);
  const arc = (cx: number, cy: number, start: number) => Array.from({ length: 13 }, (_, i) => {
    const a = direction + Math.PI * (start + i / 12);
    return new Vector3(cx + radius * Math.cos(a), cy + radius * Math.sin(a), beltZ);
  });
  const belt = new CatmullRomCurve3([...arc(inputX, inputY, 0.5), ...arc(CRANK_X, CRANK_Y, 1.5)], true);
  group.add(new Mesh(new TubeGeometry(belt, 54, 0.014, 6, true), m.felt));
  cylinder(group, 0.094, 0.032, m.iron, inputX, inputY, beltZ, 18, 'z');
  cylinder(group, 0.094, 0.039, m.brass, CRANK_X, CRANK_Y, beltZ, 18, 'z');
  cylinder(group, 0.049, 0.174, m.iron, CRANK_X, CRANK_Y, 0.667, 14, 'z');
  cylinder(group, 0.080, 0.050, m.lacquer, CRANK_X, CRANK_Y, 0.648, 16, 'z');

  // 主軸は台の下で右の箏へ。楕円の偏心子が絃ごとの押し子を作動させる。
  const shaft = new Group();
  shaft.position.set(0.06, -0.09, 0.64);
  cylinder(shaft, 0.022, 1.62, m.iron, 0, 0, 0, 12, 'x');
  for (const x of [-0.56, 0, 0.56]) {
    const cam = cylinder(shaft, 0.074, 0.031, m.brass, x, 0.027, 0, 15, 'x');
    cam.scale.z = 0.78;
    box(group, 0.063, 0.15, 0.081, m.lacquer, shaft.position.x + x + 0.061, -0.131, 0.626);
  }
  group.add(shaft);
  const edge = box(group, 0.83, 0.033, 0.044, m.brass, 0.67, -0.021, 0.524);
  edge.rotateOnAxis(new Vector3(0, 1, 0), -0.15);

  return {
    group,
    update(t: number) {
      const bow = plan.bowAt(t);
      crank.rotation.z = bow.crank;
      yoke.position.set(CRANK_X + bow.slide, CRANK_Y, CRANK_Z + 0.061);
      const spin = plan.driveAngle(t);
      spring.rotation.z = -spin * 0.36;
      shaft.rotation.x = spin;
      key.rotation.z = 2 * Math.PI * smoothstep(START_TIME + 0.24, -0.9, t);
    },
  };
}
