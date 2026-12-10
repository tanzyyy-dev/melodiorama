import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, Path, Shape,
  TorusGeometry, Vector3,
} from 'three';
import {
  AXLE_Y, BELLOWS_FLOOR, CONNECTING_ROD, PUMP_X, PUMP_Z, createDrive, pumpPose,
} from '../organ';
import { Parts, type Materials } from './model';

function gusset() {
  const points: number[] = [];
  const index: number[] = [];
  for (let ring = 0; ring <= 12; ring++) {
    const rim = ring % 2 === 0 ? 1 : 0.90;
    for (const [x, z] of [[-0.49, -0.23], [-0.42, -0.30], [0.42, -0.30], [0.49, -0.23],
      [0.49, 0.23], [0.42, 0.30], [-0.42, 0.30], [-0.49, 0.23]]) {
      points.push(x * rim, ring / 12, z * rim);
    }
    if (ring < 12) for (let j = 0; j < 8; j++) {
      const a = ring * 8 + j;
      const b = ring * 8 + (j + 1) % 8;
      index.push(a, a + 8, b, b, a + 8, b + 8);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(points, 3));
  geo.setIndex(index);
  const faceted = geo.toNonIndexed();
  geo.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

function gear(pitchRadius: number, teeth: number, depth: number, openingRadius = 0) {
  const shape = new Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const a = 2 * Math.PI * i / (teeth * 4);
    const r = pitchRadius + (i % 4 === 1 || i % 4 === 2 ? 0.007 : -0.008);
    if (i === 0) shape.moveTo(r, 0);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  if (openingRadius > 0) shape.holes.push(new Path().absarc(0, 0, openingRadius, 0, 2 * Math.PI, true));
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

export function buildPump(m: Materials, drive: ReturnType<typeof createDrive>) {
  const group = new Group();
  const fixed = new Parts();
  for (const [left, right] of [[-1.51, -0.985], [-0.895, 0.895], [0.985, 1.51]]) {
    fixed.cylinder(m.iron, (left + right) / 2, AXLE_Y, PUMP_Z, 0.024, 0.024, right - left, 'x');
  }
  fixed.box(m.iron, 0, AXLE_Y, PUMP_Z - 0.034, 0.207, 0.175, 0.166);
  for (const x of [-1.47, -0.43, 0.43, 1.47]) {
    fixed.box(m.enamel, x, 0.59, PUMP_Z, 0.078, 0.68, 0.12);
    fixed.cylinder(m.brass, x, AXLE_Y, PUMP_Z, 0.063, 0.063, 0.093, 'x');
  }
  // モーター、給気口、二つのふいごを結ぶ集合管。
  fixed.cylinder(m.enamel, 0, 0.635, -0.13, 0.16, 0.16, 0.47, 'x');
  for (let i = -4; i <= 4; i++) fixed.cylinder(m.iron, i * 0.049, 0.635, -0.13, 0.173, 0.173, 0.015, 'x');
  fixed.box(m.dark, 0, 0.43, -0.16, 0.32, 0.14, 0.25);
  fixed.cylinder(m.iron, 0, 0.635, 0.09, 0.060, 0.060, 0.23, 'z');
  for (const x of PUMP_X) {
    fixed.box(m.oak, x, BELLOWS_FLOOR - 0.023, PUMP_Z, 1.02, 0.055, 0.64);
    fixed.box(m.brass, x, BELLOWS_FLOOR + 0.009, PUMP_Z, 1.015, 0.014, 0.645);
    fixed.tube(m.copper, 0.044, [[x, 0.34, 0.02], [x, 0.35, -0.29], [x, 0.48, -0.49]]);
  }
  fixed.cylinder(m.copper, 0, 0.48, -0.49, 0.068, 0.068, 2.55, 'x');
  fixed.cylinder(m.iron, 0, 1.084, 0.56, 0.128, 0.128, 0.092, 'z');
  fixed.cylinder(m.brass, 0, 1.083, 0.606, 0.126, 0.126, 0.025, 'z');
  fixed.cylinder(m.ivory, 0, 1.083, 0.625, 0.106, 0.106, 0.022, 'z');
  const arc = 1.13;
  for (let i = 0; i <= 12; i++) {
    const a = -arc + 2 * arc * i / 12;
    const mark = new BoxGeometry(i % 3 === 0 ? 0.008 : 0.004, 0.013, 0.005).rotateZ(-a);
    fixed.piece(m.dark, mark, 0.089 * Math.sin(a), 1.083 + 0.089 * Math.cos(a), 0.639);
  }
  fixed.attach(group);

  const fly = new Group();
  fly.position.set(0, AXLE_Y, PUMP_Z + 0.033);
  group.add(fly);
  const wheelParts = new Parts();
  const ring = new Mesh(gear(0.19, 44, 0.018, 0.154), m.copper);
  ring.position.z = -0.026;
  fly.add(ring);
  wheelParts.piece(m.copper, new TorusGeometry(0.202, 0.022, 12, 40));
  wheelParts.piece(m.gold, new TorusGeometry(0.194, 0.008, 8, 40), 0, 0, 0.021);
  wheelParts.cylinder(m.iron, 0, 0, 0, 0.048, 0.048, 0.073, 'z');
  for (let i = 0; i < 7; i++) {
    const a = 2 * Math.PI * i / 7;
    wheelParts.piece(m.brass, new BoxGeometry(0.024, 0.179, 0.029).rotateZ(a),
      -Math.sin(a) * 0.107, Math.cos(a) * 0.107, 0);
  }
  wheelParts.attach(fly);
  const driveGear = new Mesh(gear(0.095, 22, 0.018), m.brass);
  driveGear.position.set(0, 0.635, PUMP_Z + 0.007);
  group.add(driveGear);

  const needle = new Group();
  needle.position.set(0, 1.083, 0.645);
  const hand = new Mesh(new BoxGeometry(0.008, 0.081, 0.007), m.felt);
  hand.position.y = 0.031;
  needle.add(hand, new Mesh(new CylinderGeometry(0.014, 0.014, 0.011, 16).rotateX(Math.PI / 2), m.brass));
  group.add(needle);

  const foldGeometry = gusset();
  const boardGeometry = new BoxGeometry(1.02, 0.033, 0.65);
  const rodGeometry = new CylinderGeometry(0.018, 0.021, CONNECTING_ROD, 14);
  const pinGeometry = new CylinderGeometry(0.031, 0.031, 0.11, 16).rotateZ(Math.PI / 2);
  const crankGeometry = new CylinderGeometry(0.101, 0.101, 0.023, 22).rotateZ(Math.PI / 2);
  const pumps = PUMP_X.map((x) => {
    const folds = new Mesh(foldGeometry, m.leather);
    folds.position.set(x, BELLOWS_FLOOR, PUMP_Z);
    const board = new Mesh(boardGeometry, m.oak);
    const rod = new Mesh(rodGeometry, m.brass);
    const pin = new Mesh(pinGeometry, m.gold);
    const cheeks = [-0.049, 0.049].map((offset) => {
      const cheek = new Mesh(crankGeometry, m.iron);
      cheek.position.set(x + offset, AXLE_Y, PUMP_Z);
      return cheek;
    });
    for (const mesh of [folds, board, rod, pin, ...cheeks]) mesh.castShadow = true;
    group.add(folds, board, rod, pin, ...cheeks);
    return { x, folds, board, rod, pin };
  });

  const direction = new Vector3();
  const up = new Vector3(0, 1, 0);
  return {
    group,
    update(t: number) {
      const angle = drive.angle(t);
      fly.rotation.z = angle;
      driveGear.rotation.z = -angle * 2 + Math.PI / 44;
      for (const [i, { x, folds, board, rod, pin }] of pumps.entries()) {
        const { pinY, pinZ, headY } = pumpPose(angle + i * Math.PI);
        folds.scale.y = headY - BELLOWS_FLOOR;
        board.position.set(x, headY, PUMP_Z);
        pin.position.set(x, pinY, pinZ);
        rod.position.set(x, (pinY + headY) * 0.5, (pinZ + PUMP_Z) * 0.5);
        direction.set(0, pinY - headY, pinZ - PUMP_Z).normalize();
        rod.quaternion.setFromUnitVectors(up, direction);
      }
      const pressure = drive.pressure(t);
      needle.rotation.z = arc - pressure * (1.86 + 0.043 * Math.sin(angle * 2));
    },
  };
}
