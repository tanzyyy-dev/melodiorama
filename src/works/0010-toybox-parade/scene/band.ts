import {
  BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, type Material,
} from 'three';
import {
  BARS, DECK_BACK, DECK_FRONT, DECK_HALF_W, DECK_THICK, DECK_Y, GLOCK, METAL, NODE, POST_X, POST_Z,
  RACK_ABOVE, RACK_BELOW, RISER_FRONT, RISER_H, SOLDIER, type Bar, type Instrument,
} from '../layout';
import { lastIndexAtOrBefore } from '../../../core/timeline/types';
import { armAt, type Motion } from '../motion';
import { box, cylinder } from './geometry';
import type { Materials } from './materials';

function shadow<T extends Mesh>(mesh: T): T {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 音板と、節の位置で板を支える台枠 (2 本のレールは音板の長さに合わせて斜めになる) */
function buildInstrument(group: Group, m: Materials, inst: Instrument) {
  const bars = BARS.filter((b) => b.instrument === inst);
  const support = inst.top - 0.006 - inst.thickness / 2;
  for (const side of [-1, 1]) {
    const a = bars[0];
    const b = bars.at(-1)!;
    const za = inst.z + side * a.length * (0.5 - NODE);
    const zb = inst.z + side * b.length * (0.5 - NODE);
    const x0 = a.x - inst.spacing * 0.6;
    const x1 = b.x + inst.spacing * 0.6;
    const len = Math.hypot(x1 - x0, zb - za);
    const rail = shadow(box(group, len, 0.03, 0.028, m.walnut, (x0 + x1) / 2, support - 0.021 + 0.006, (za + zb) / 2));
    rail.rotation.y = -Math.atan2(zb - za, x1 - x0);
    const felt = box(group, len, 0.008, 0.02, inst === GLOCK ? m.felt : m.feltGreen,
      (x0 + x1) / 2, support + 0.002, (za + zb) / 2);
    felt.rotation.y = rail.rotation.y;
    for (const end of [{ x: x0, z: za }, { x: x1, z: zb }]) {
      shadow(box(group, 0.04, support - inst.floor - 0.03, 0.04, m.walnut, end.x, (support + inst.floor) / 2 - 0.016, end.z));
    }
  }
  const meshes: Mesh[] = [];
  for (const bar of bars) {
    const material = inst === GLOCK ? m.bars[bar.index] : m.aluminium;
    const mesh = shadow(box(group, inst.width, inst.thickness, bar.length, material, bar.x, inst.top, inst.z));
    meshes.push(mesh);
    for (const side of [-1, 1]) {
      cylinder(group, 0.0035, 0.02, m.brass, bar.x, inst.top - 0.004, inst.z + side * bar.length * (0.5 - NODE), 8);
    }
  }
  return meshes;
}

interface SoldierParts {
  readonly arm: Group;
  readonly bar: Bar;
}

function buildSoldier(group: Group, m: Materials, bar: Bar, coat: Material, trim: Material): SoldierParts {
  const s = bar.instrument.scale;
  const body = new Group();
  body.position.set(bar.x - SOLDIER.shoulderX * s, bar.instrument.floor, bar.instrument.soldierZ);
  body.scale.setScalar(s);
  group.add(body);
  // 台座 (ブリキの兵隊の足もとの板)
  shadow(cylinder(body, 0.05, 0.014, m.black, 0, 0.007, 0, 18));
  for (const x of [-0.019, 0.019]) {
    shadow(cylinder(body, 0.017, 0.05, m.black, x, 0.039, 0.002, 12));
    shadow(cylinder(body, 0.018, 0.1, m.white, x, 0.11, 0, 12));
  }
  const torso = shadow(new Mesh(new CylinderGeometry(0.041, SOLDIER.bodyRadius, 0.15, 20), coat));
  torso.position.y = 0.228;
  body.add(torso);
  shadow(cylinder(body, 0.047, 0.018, m.white, 0, 0.17, 0, 20));
  box(body, 0.022, 0.016, 0.01, m.gold, 0, 0.17, 0.046);
  for (const y of [0.205, 0.235, 0.265]) {
    const button = new Mesh(new SphereGeometry(0.0055, 8, 6), m.gold);
    button.position.set(0, y, 0.043);
    body.add(button);
  }
  // 肩章
  for (const x of [-SOLDIER.shoulderX, SOLDIER.shoulderX]) {
    const epaulette = new Mesh(new SphereGeometry(0.019, 12, 8), m.gold);
    epaulette.scale.y = 0.55;
    epaulette.position.set(x * 0.86, 0.297, 0);
    body.add(epaulette);
  }
  const head = shadow(new Mesh(new SphereGeometry(0.038, 20, 14), m.skin));
  head.position.y = 0.338;
  body.add(head);
  for (const x of [-0.019, 0.019]) {
    const cheek = new Mesh(new SphereGeometry(0.0085, 10, 8), m.cheek);
    cheek.position.set(x, 0.33, 0.033);
    body.add(cheek);
    const eye = new Mesh(new SphereGeometry(0.0042, 8, 6), m.black);
    eye.position.set(x * 0.75, 0.345, 0.035);
    body.add(eye);
  }
  shadow(cylinder(body, 0.036, 0.1, m.black, 0, 0.405, -0.002, 20));
  cylinder(body, 0.038, 0.012, trim, 0, 0.36, -0.002, 20);
  box(body, 0.012, 0.03, 0.01, m.gold, 0, 0.395, 0.035);
  const plume = new Mesh(new SphereGeometry(0.014, 10, 8), trim);
  plume.position.set(0, 0.462, 0.012);
  body.add(plume);
  // 左腕は体の横に下ろしている
  const left = shadow(cylinder(body, 0.014, 0.12, coat, -SOLDIER.shoulderX, 0.24, 0.004, 10));
  left.rotation.z = -0.08;
  const glove = new Mesh(new SphereGeometry(0.015, 10, 8), m.white);
  glove.position.set(-SOLDIER.shoulderX - 0.006, 0.172, 0.006);
  body.add(glove);

  // 右腕と撥: 肩の軸 (x 軸まわり) で回る。+z が撥の先。
  const arm = new Group();
  arm.position.set(bar.pivot.x, bar.pivot.y, bar.pivot.z);
  group.add(arm);
  const upper = shadow(new Mesh(new CylinderGeometry(0.014 * s, 0.013 * s, 0.1 * s, 10), coat));
  upper.rotation.x = Math.PI / 2;
  upper.position.z = 0.045 * s;
  arm.add(upper);
  const hand = new Mesh(new SphereGeometry(0.015 * s, 10, 8), m.white);
  hand.position.z = 0.1 * s;
  arm.add(hand);
  const stick = shadow(new Mesh(new CylinderGeometry(0.0045, 0.0045, bar.reach - 0.1 * s, 8), m.maple));
  stick.rotation.x = Math.PI / 2;
  stick.position.z = (bar.reach + 0.1 * s) / 2 - bar.instrument.headRadius * 0.5;
  arm.add(stick);
  const ball = shadow(new Mesh(new SphereGeometry(bar.instrument.headRadius, 16, 12),
    bar.instrument === GLOCK ? m.malletHead : m.malletDark));
  ball.position.z = bar.reach;
  arm.add(ball);
  return { arm, bar };
}

export function buildBand(m: Materials, motion: Motion) {
  const group = new Group();
  group.position.y = DECK_Y;
  const deck = shadow(box(group, DECK_HALF_W * 2, DECK_THICK, DECK_FRONT - DECK_BACK, m.boxBlue,
    0, -DECK_THICK / 2, (DECK_FRONT + DECK_BACK) / 2));
  deck.receiveShadow = true;
  shadow(box(group, DECK_HALF_W * 2 - 0.08, RISER_H, RISER_FRONT - DECK_BACK - 0.02, m.boxRed,
    0, RISER_H / 2, (RISER_FRONT + DECK_BACK) / 2 + 0.01));
  box(group, DECK_HALF_W * 2 - 0.07, 0.012, 0.012, m.gold, 0, RISER_H - 0.006, RISER_FRONT + 0.004);
  box(group, DECK_HALF_W * 2 + 0.005, 0.012, 0.012, m.gold, 0, -0.006, DECK_FRONT + 0.002);

  // 床を持ち上げる歯竿の柱と、柱のあいだに渡した小旗の綱
  for (const side of [-1, 1]) {
    shadow(box(group, 0.024, RACK_ABOVE + RACK_BELOW, 0.05, m.brass, side * POST_X, (RACK_ABOVE - RACK_BELOW) / 2, POST_Z));
    for (let i = 0; i < Math.floor((RACK_ABOVE + RACK_BELOW - 0.03) / 0.0215); i++) {
      box(group, 0.008, 0.009, 0.044, m.iron, side * (POST_X + 0.014), -RACK_BELOW + 0.02 + i * 0.0215, POST_Z);
    }
    box(group, 0.036, 0.008, 0.06, m.gold, side * POST_X, RACK_ABOVE + 0.004, POST_Z);
  }
  const cord = cylinder(group, 0.003, POST_X * 2, m.white, 0, RACK_ABOVE - 0.03, POST_Z, 6, 'x');
  cord.position.y = RACK_ABOVE - 0.03;
  for (let i = 0; i < 13; i++) {
    const x = -POST_X + (i + 0.5) * POST_X * 2 / 13;
    const sag = 0.05 * (1 - (x / POST_X) ** 2);
    const flag = new Mesh(new BoxGeometry(0.05, 0.07, 0.003), m.pennants[i % 4]);
    flag.geometry.translate(0, -0.035, 0);
    flag.position.set(x, RACK_ABOVE - 0.03 - sag, POST_Z);
    flag.scale.x = 0.9;
    group.add(flag);
  }

  const glockBars = buildInstrument(group, m, GLOCK);
  const metalBars = buildInstrument(group, m, METAL);
  const soldiers = BARS.map((bar) => bar.instrument === GLOCK
    ? buildSoldier(group, m, bar, m.coatRed, m.gold)
    : buildSoldier(group, m, bar, m.coatBlue, m.coatRed));
  const barMeshes = [...metalBars, ...glockBars];
  const strikeTimes = motion.lanes.map((lane) => lane.strikes.map((s) => s.time));

  return {
    group,
    update(t: number) {
      group.position.y = DECK_Y + motion.deck(t);
      for (const [i, soldier] of soldiers.entries()) {
        const lane = motion.lanes[i];
        const pose = armAt(lane, t);
        soldier.arm.rotation.x = -(soldier.bar.restAngle + pose.phi);
        // 打った音板の揺れ: 減衰する曲げ振動を見える速さに落として表す
        // (中央が持ち上がる向きだけを、1 mm 以下で。支えの節の上では動かない)
        const strike = lane.strikes[lastIndexAtOrBefore(strikeTimes[i], t)];
        const age = strike ? t - strike.time : Infinity;
        const sway = age < 1.2 ? 0.0009 * strike.top * Math.exp(-age * 3.2) * Math.abs(Math.sin(age * 55)) : 0;
        barMeshes[i].position.y = soldier.bar.instrument.top + sway;
      }
    },
  };
}
