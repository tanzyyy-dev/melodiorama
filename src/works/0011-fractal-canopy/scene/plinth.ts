import {
  BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, TorusGeometry, Vector3,
  type Material,
} from 'three';
import {
  DRUM, DRUM_LENGTH, GROUND_PLATES, PLINTH, TRACKS, WEIGHT, WHEEL, readerAngle, trackX, wheelTrackX,
} from '../layout';
import { hammerAt, type Motion } from '../motion';
import { BASS, VIOLINS } from '../score';
import type { Materials } from './materials';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

function box(group: Group, w: number, h: number, d: number, mat: Material, x: number, y: number, z: number) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function cylinderX(group: Group, r: number, len: number, mat: Material, x: number, y: number, z: number, sides = 32) {
  const mesh = new Mesh(new CylinderGeometry(r, r, len, sides), mat);
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

/** 断面の角度 a (+z から上へ) の、半径方向と接線方向 (角度の増える向き) */
const radialOf = (a: number) => new Vector3(0, Math.sin(a), Math.cos(a));
const tangentOf = (a: number) => new Vector3(0, Math.cos(a), -Math.sin(a));
const orient = (a: number) => new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(X, radialOf(a), tangentOf(a).negate()));

/** 円筒の上のピン (InstancedMesh)。lift..release の角度の範囲に、高さ height で立つ */
function pinMesh(pins: readonly { x: number; lift: number; release: number; height: number }[], radius: number,
  width: number, mat: Material) {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), mat, pins.length);
  const m = new Matrix4();
  for (const [i, pin] of pins.entries()) {
    const mid = (pin.lift + pin.release) / 2;
    const arc = Math.max(0.0015, radius * (pin.lift - pin.release));
    const at = radialOf(mid).multiplyScalar(radius + pin.height / 2);
    at.x = pin.x;
    mesh.setMatrixAt(i, m.compose(at, orient(mid), new Vector3(width, pin.height, arc)));
  }
  return mesh;
}

/** 読み取りの鍵: 円筒の面に載る短い腕。ピンに押されると外へ持ち上がる */
interface KeyRow {
  readonly mesh: InstancedMesh;
  readonly angle: number;
  readonly xs: readonly number[];
  readonly lanes: readonly Motion['lanes'][number][];
  readonly radius: number;
  readonly pinHeight: number;
  readonly center: Vector3;
}

function keyRow(group: Group, m: Materials, angle: number, xs: readonly number[], lanes: KeyRow['lanes'],
  radius: number, pinHeight: number, center: Vector3, width: number): KeyRow {
  const mesh = new InstancedMesh(new BoxGeometry(width, 0.05, 0.007), m.brass, xs.length);
  mesh.castShadow = true;
  group.add(mesh);
  // 鍵の付け根の軸受けの棒と、引き線の束 (台座の天井へ)
  const frame = radialOf(angle).multiplyScalar(radius + 0.062).add(center);
  const span = Math.max(...xs) - Math.min(...xs) + 0.03;
  const mid = (Math.max(...xs) + Math.min(...xs)) / 2;
  const bar = box(group, span, 0.014, 0.014, m.brass, mid, frame.y, frame.z);
  bar.quaternion.copy(orient(angle));
  const top = PLINTH.h - 0.03;
  for (let i = 0; i < 7; i++) {
    const x = Math.min(...xs) + (i + 0.5) * (span - 0.03) / 7;
    box(group, 0.0016, top - frame.y, 0.0016, m.iron, x, (top + frame.y) / 2, frame.z + 0.004);
  }
  return { mesh, angle, xs, lanes, radius, pinHeight, center };
}

function updateKeys(row: KeyRow, t: number) {
  const m = new Matrix4();
  const q = orient(row.angle);
  const radial = radialOf(row.angle);
  for (const [i, lane] of row.lanes.entries()) {
    const lift = hammerAt(lane, t).key * row.pinHeight;
    const at = radial.clone().multiplyScalar(row.radius + 0.002 + lift + 0.025).add(row.center);
    at.x = row.xs[i];
    row.mesh.setMatrixAt(i, m.compose(at, q, new Vector3(1, 1, 1)));
  }
  row.mesh.instanceMatrix.needsUpdate = true;
}

export function buildPlinth(m: Materials, motion: Motion) {
  const group = new Group();
  const { w, d, h } = PLINTH;
  const wall = 0.03;
  // 台座: 胡桃材の箱。正面はガラス窓で、中の胴と 3 列の鍵が見える
  box(group, w, wall, d, m.walnut, 0, wall / 2, 0);
  box(group, w + 0.06, 0.04, d + 0.06, m.walnut, 0, h - 0.02, 0);
  box(group, w + 0.07, 0.012, d + 0.07, m.brass, 0, h - 0.046, 0);
  box(group, w + 0.08, 0.05, d + 0.08, m.walnut, 0, 0.025, 0);
  box(group, wall, h - 0.04, d, m.walnut, -w / 2 + wall / 2, h / 2, 0);
  box(group, wall, h - 0.04, d, m.walnut, w / 2 - wall / 2, h / 2, 0);
  box(group, w, h - 0.04, wall, m.walnut, 0, h / 2, -d / 2 + wall / 2);
  const glass = new Mesh(new BoxGeometry(w - 0.1, h - 0.2, 0.006), m.glass);
  glass.position.set(0, h / 2 + 0.02, d / 2 - 0.01);
  group.add(glass);
  for (const [gw, gh, x, y] of [[w, 0.07, 0, 0.085], [w, 0.06, 0, h - 0.07], [0.05, h, -w / 2 + 0.025, h / 2], [0.05, h, w / 2 - 0.025, h / 2]] as const) {
    box(group, gw, gh, 0.03, m.walnut, x, y, d / 2 - 0.015);
  }
  // 幹の根もとを受ける真鍮の座金
  const socket = new Mesh(new CylinderGeometry(0.11, 0.14, 0.05, 32), m.brass);
  socket.position.set(0, h + 0.025, 0);
  group.add(socket);

  // 胴
  const drumCenter = new Vector3(0, DRUM.y, DRUM.z);
  const drum = new Group();
  drum.position.copy(drumCenter);
  group.add(drum);
  cylinderX(drum, DRUM.radius, DRUM_LENGTH, m.brass, 0, 0, 0, 64);
  for (const side of [-1, 1]) cylinderX(drum, DRUM.radius + 0.012, 0.014, m.darkBrass, side * (DRUM_LENGTH / 2 + 0.007), 0, 0, 64);
  cylinderX(group, 0.016, w - 2 * wall, m.steel, 0, DRUM.y, DRUM.z, 12);
  drum.add(pinMesh(motion.pins.map((p) => ({ x: trackX(p.track), lift: p.lift, release: p.release, height: p.height })),
    DRUM.radius, 0.0034, m.iron));

  // 3 列の読み取り: 列 k の鍵は、大枝 k の板に引き線でつながる
  const rows: KeyRow[] = [];
  for (let voice = 0; voice < VIOLINS; voice++) {
    rows.push(keyRow(group, m, readerAngle(voice), TRACKS.map((tr) => trackX(tr.index)),
      TRACKS.map((tr) => motion.laneOf(motion.keyPlate(voice, tr))), DRUM.radius, DRUM.pinHeight, drumCenter, 0.0052));
  }

  // 低音の輪 (台座の左の面の外)。軸は壁を抜けて中の増速歯車へ
  const wheelCenter = new Vector3(WHEEL.x, WHEEL.y, WHEEL.z);
  const wheel = new Group();
  wheel.position.copy(wheelCenter);
  group.add(wheel);
  const wheelLength = GROUND_PLATES.length * WHEEL.trackStep + 0.02;
  cylinderX(wheel, WHEEL.radius, wheelLength, m.brass, 0, 0, 0, 48);
  for (const side of [-1, 1]) cylinderX(wheel, WHEEL.radius + 0.01, 0.01, m.darkBrass, side * (wheelLength / 2 + 0.005), 0, 0, 48);
  for (let i = 0; i < 8; i++) {
    const spoke = box(wheel, 0.008, WHEEL.radius * 1.9, 0.014, m.darkBrass, -wheelLength / 2 - 0.012, 0, 0);
    spoke.rotation.x = i * Math.PI / 4;
  }
  cylinderX(group, 0.014, 0.14, m.steel, -w / 2 - 0.03, WHEEL.y, WHEEL.z, 12);
  wheel.add(pinMesh(motion.wheelPins.map((p) => ({
    x: wheelTrackX(GROUND_PLATES.indexOf(p.plate.midi)) - WHEEL.x, lift: p.lift, release: p.release, height: p.height,
  })), WHEEL.radius, 0.008, m.iron));
  const bassRow = keyRow(group, m, WHEEL.reader, GROUND_PLATES.map((_, i) => wheelTrackX(i)),
    GROUND_PLATES.map((midi) => motion.laneOf(motion.strikes.find((s) => s.voice === BASS && s.note.midi === midi)!.plate)),
    WHEEL.radius, DRUM.pinHeight * 2.2, wheelCenter, 0.009);
  rows.push(bassRow);

  // 錘のガラスの筒・錘・滑車・綱
  const column = new Mesh(new CylinderGeometry(0.1, 0.1, WEIGHT.column, 32, 1, true), m.glass);
  column.position.set(WEIGHT.x, WEIGHT.column / 2, WEIGHT.z);
  group.add(column);
  for (const y of [0.03, WEIGHT.column - 0.02]) {
    const ring = new Mesh(new CylinderGeometry(0.115, 0.115, 0.04, 32), m.brass);
    ring.position.set(WEIGHT.x, y, WEIGHT.z);
    group.add(ring);
  }
  const weight = new Mesh(new CylinderGeometry(WEIGHT.radius, WEIGHT.radius, WEIGHT.height, 28), m.darkBrass);
  weight.castShadow = true;
  group.add(weight);
  const pulleyR = 0.05;
  const pulleyAt = new Vector3(WEIGHT.x - pulleyR, WEIGHT.column + 0.07, WEIGHT.z);
  const pulley = new Mesh(new TorusGeometry(pulleyR, 0.009, 8, 28), m.brass);
  pulley.position.copy(pulleyAt);
  group.add(pulley);
  box(group, 0.012, 0.1, 0.03, m.iron, WEIGHT.x - pulleyR, WEIGHT.column + 0.03, WEIGHT.z - 0.02);
  const cordUp = new Mesh(new CylinderGeometry(0.003, 0.003, 1, 6), m.cord);
  const cordDown = new Mesh(new CylinderGeometry(0.003, 0.003, 1, 6), m.cord);
  group.add(cordUp, cordDown);
  const intake = new Vector3(w / 2 - 0.05, h, WEIGHT.z);
  const leftTangent = new Vector3(pulleyAt.x - pulleyR, pulleyAt.y, pulleyAt.z);
  const link = (mesh: Mesh, a: Vector3, b: Vector3) => {
    const dlt = b.clone().sub(a);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.scale.set(1, dlt.length(), 1);
    mesh.quaternion.setFromUnitVectors(Y, dlt.normalize());
  };
  link(cordDown, leftTangent, intake);

  // 調速機 (空気の羽根) と止め金
  const flyAt = new Vector3(0.52, h, 0.3);
  const spindle = new Mesh(new CylinderGeometry(0.006, 0.006, 0.2, 8), m.steel);
  spindle.position.set(flyAt.x, h + 0.1, flyAt.z);
  group.add(spindle);
  const fly = new Group();
  fly.position.set(flyAt.x, h + 0.16, flyAt.z);
  group.add(fly);
  for (const side of [-1, 1]) {
    const vane = box(fly, 0.07, 0.05, 0.003, m.brass, side * 0.042, 0, 0);
    vane.castShadow = true;
  }
  const brake = new Group();
  brake.position.set(flyAt.x + 0.11, h + 0.06, flyAt.z);
  group.add(brake);
  box(brake, 0.1, 0.012, 0.012, m.iron, -0.05, 0, 0);
  box(group, 0.02, 0.06, 0.02, m.iron, flyAt.x + 0.11, h + 0.03, flyAt.z);

  return {
    group,
    update(t: number) {
      drum.rotation.x = -motion.drumAngle(t);
      wheel.rotation.x = -motion.wheelAngle(t);
      for (const row of rows) updateKeys(row, t);
      const y = motion.weight(t);
      weight.position.set(WEIGHT.x, y + WEIGHT.height / 2, WEIGHT.z);
      const rightTangent = new Vector3(pulleyAt.x + pulleyR, pulleyAt.y, pulleyAt.z);
      link(cordUp, new Vector3(WEIGHT.x, y + WEIGHT.height, WEIGHT.z), rightTangent);
      pulley.rotation.z = (WEIGHT.top - y) / pulleyR;
      fly.rotation.y = motion.fly(t);
      // 止め金: 前奏で持ち上がって羽根を放し、最後の和音のあと下りて羽根を押さえる
      brake.rotation.z = 0.55 * motion.brake(t);
    },
  };
}
