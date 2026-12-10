import {
  BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  PlaneGeometry, Shape, SphereGeometry, Vector3, type CanvasTexture,
} from 'three';
import {
  BOX_D, BOX_H, BOX_W, DRUM, LANES, PARTITION_Z, PINION_R, PINION_Y, POST_X, POST_Z, WALL, laneX,
} from '../layout';
import { armAt, type Motion } from '../motion';
import { box, cylinder, link } from './geometry';
import type { Materials } from './materials';

function cog(radius: number, teeth: number, depth: number) {
  const shape = new Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const a = 2 * Math.PI * i / (teeth * 4);
    const r = radius * (i % 4 === 1 || i % 4 === 2 ? 1 : 0.86);
    if (i === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** ピン (振り上げのあいだ従動子を押し上げる斜面と、外れる崖) を 1 つの形状にまとめる */
function pinGeometry(pins: Motion['pins']) {
  const positions: number[] = [];
  const r = DRUM.radius;
  const w = 0.011;
  const at = (x: number, psi: number, radius: number) => [x, radius * Math.cos(psi), radius * Math.sin(psi)];
  for (const pin of pins) {
    const x = laneX(pin.lane);
    const a = pin.from;
    const b = pin.to;
    const corners = [
      at(x - w, a, r), at(x + w, a, r), at(x - w, b, r), at(x + w, b, r),
      at(x - w, b, r + pin.height), at(x + w, b, r + pin.height),
    ];
    const tri = (i: number, j: number, k: number) => positions.push(...corners[i], ...corners[j], ...corners[k]);
    tri(0, 4, 2); tri(1, 3, 5); // 側面
    tri(0, 1, 5); tri(0, 5, 4); // 斜面
    tri(2, 4, 5); tri(2, 5, 3); // 崖
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const FOLLOWER_PIVOT_Z = DRUM.z - 0.07;
const FOLLOWER_PIVOT_Y = DRUM.y + DRUM.radius + 0.032;
const ROLLER = 0.007;

export function buildBox(m: Materials, motion: Motion, paper: CanvasTexture) {
  const group = new Group();
  const hw = BOX_W / 2;
  const hd = BOX_D / 2;
  const shade = (mesh: Mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };

  // 箱の側面・背面・底
  shade(box(group, BOX_W, 0.015, BOX_D, m.walnut, 0, 0.0075, 0));
  shade(box(group, BOX_W, BOX_H, WALL, m.boxRed, 0, BOX_H / 2, -hd + WALL / 2));
  for (const side of [-1, 1]) {
    shade(box(group, WALL, BOX_H, BOX_D - 2 * WALL, m.boxRed, side * (hw - WALL / 2), BOX_H / 2, 0));
    box(group, 0.004, BOX_H * 0.62, BOX_D * 0.78, m.boxCream, side * (hw + 0.001), BOX_H * 0.5, 0);
    box(group, 0.006, BOX_H * 0.56, BOX_D * 0.72, m.boxRed, side * (hw + 0.002), BOX_H * 0.5, 0);
  }
  // 正面: 窓の枠
  const win = { x: 0.98, y0: 0.075, y1: 0.5 };
  const fz = hd - WALL / 2;
  shade(box(group, BOX_W, win.y0, WALL, m.boxRed, 0, win.y0 / 2, fz));
  shade(box(group, BOX_W, BOX_H - win.y1, WALL, m.boxRed, 0, (BOX_H + win.y1) / 2, fz));
  for (const side of [-1, 1]) {
    shade(box(group, hw - win.x, win.y1 - win.y0, WALL, m.boxRed, side * (hw + win.x) / 2, (win.y0 + win.y1) / 2, fz));
  }
  for (const y of [win.y0, win.y1]) box(group, win.x * 2 + 0.04, 0.02, 0.012, m.gold, 0, y, hd + 0.004);
  for (const x of [-win.x, win.x]) box(group, 0.02, win.y1 - win.y0 + 0.02, 0.012, m.gold, x, (win.y0 + win.y1) / 2, hd + 0.004);
  const glass = new Mesh(new PlaneGeometry(win.x * 2, win.y1 - win.y0), m.glass);
  glass.position.set(0, (win.y0 + win.y1) / 2, hd - WALL / 2);
  group.add(glass);
  box(group, BOX_W, 0.03, 0.03, m.gold, 0, BOX_H - 0.015, hd + 0.006);
  box(group, BOX_W + 0.02, 0.03, BOX_D + 0.02, m.boxBlue, 0, 0.015, 0);
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) {
    const ball = new Mesh(new SphereGeometry(0.03, 14, 10), m.gold);
    ball.position.set(x, BOX_H + 0.005, z);
    group.add(ball);
  }
  // 胴の区画のふたと仕切り
  shade(box(group, BOX_W - 2 * WALL, 0.03, hd - WALL - PARTITION_Z + 0.02, m.boxBlue, 0, BOX_H - 0.015,
    (hd - WALL + PARTITION_Z - 0.02) / 2));
  shade(box(group, BOX_W - 2 * WALL, BOX_H - 0.045, 0.02, m.walnut, 0, (BOX_H - 0.03) / 2 + 0.01, PARTITION_Z - 0.01));

  // ピンを植えた胴
  const drum = new Group();
  drum.position.set(0, DRUM.y, DRUM.z);
  group.add(drum);
  const left = laneX(0) - 0.045;
  const right = laneX(LANES - 1) + 0.045;
  const body = shade(cylinder(drum, DRUM.radius, right - left, m.brass, (left + right) / 2, 0, 0, 48, 'x'));
  body.material = new MeshStandardMaterial({ color: 0xcaa266, roughness: 0.28, metalness: 0.88 });
  const pins = new Mesh(pinGeometry(motion.pins), m.steel);
  pins.castShadow = true;
  drum.add(pins);
  for (let lane = 0; lane < LANES; lane++) {
    const groove = new Mesh(new CylinderGeometry(DRUM.radius + 0.0012, DRUM.radius + 0.0012, 0.003, 48), m.iron);
    groove.rotation.z = Math.PI / 2;
    groove.position.x = laneX(lane) + DRUM.laneStep / 2;
    if (lane < LANES - 1) drum.add(groove);
  }
  const drumGear = new Mesh(cog(0.1, 36, 0.014), m.gold);
  drumGear.rotation.y = Math.PI / 2;
  drumGear.position.x = right + 0.012;
  drum.add(drumGear);
  for (const x of [left - 0.03, right + 0.05]) {
    shade(box(group, 0.024, DRUM.y - 0.015, 0.05, m.iron, x, (DRUM.y + 0.015) / 2, DRUM.z));
    cylinder(group, 0.012, 0.03, m.steel, x, DRUM.y, DRUM.z, 12, 'x');
  }

  // 従動子: 後ろの軸で支えた真鍮の腕。先の小さな転子が胴の頂に乗る。
  const followerArm = new CylinderGeometry(0.0045, 0.0045, 1, 8);
  const followers = Array.from({ length: LANES }, (_, lane) => {
    const g = new Group();
    g.position.set(laneX(lane), FOLLOWER_PIVOT_Y, FOLLOWER_PIVOT_Z);
    const arm = new Mesh(followerArm, m.brass);
    const roller = new Mesh(new CylinderGeometry(ROLLER, ROLLER, 0.012, 12), m.steel);
    roller.rotation.z = Math.PI / 2;
    g.add(arm, roller);
    group.add(g);
    // 腕の後ろから上へ、楽団の床下へ伸びる引き線
    const wire = cylinder(group, 0.0022, 0.18, m.steel, laneX(lane), FOLLOWER_PIVOT_Y + 0.1, FOLLOWER_PIVOT_Z - 0.012, 6);
    return { g, arm, roller, wire };
  });
  cylinder(group, 0.006, right - left + 0.06, m.iron, (left + right) / 2, FOLLOWER_PIVOT_Y, FOLLOWER_PIVOT_Z, 10, 'x');

  // ゼンマイの香箱と巻き鍵 (右側面)。巻いた鍵は動いているあいだ少しずつ戻る。
  const springX = right + 0.085;
  const spring = new Group();
  spring.position.set(springX, DRUM.y - 0.12, DRUM.z - 0.01);
  group.add(spring);
  const barrel = shade(cylinder(spring, 0.07, 0.07, m.brass, 0, 0, 0, 32, 'x'));
  barrel.material = m.gold;
  const ratchet = new Mesh(cog(0.055, 18, 0.01), m.steel);
  ratchet.rotation.y = Math.PI / 2;
  ratchet.position.x = -0.04;
  spring.add(ratchet);
  const arbor = cylinder(group, 0.011, hw - springX + 0.05, m.steel, (springX + hw + 0.05) / 2, spring.position.y, spring.position.z, 10, 'x');
  arbor.castShadow = true;
  const key = new Group();
  key.position.set(hw + 0.07, spring.position.y, spring.position.z);
  group.add(key);
  cylinder(key, 0.012, 0.06, m.gold, -0.03, 0, 0, 10, 'x');
  const bow = new Mesh(new SphereGeometry(0.06, 20, 14), m.gold);
  bow.scale.set(0.22, 1, 1.55);
  bow.position.x = 0.012;
  key.add(bow);
  for (const z of [-0.055, 0.055]) {
    const hole = new Mesh(new SphereGeometry(0.022, 12, 8), m.boxRed);
    hole.scale.set(0.35, 1, 1);
    hole.position.set(0.02, 0, z);
    key.add(hole);
  }
  shade(bow);

  // 床を上げ下げする小歯車 (箱の内側の後ろの角)
  const pinions = [-1, 1].map((side) => {
    const g = new Mesh(cog(PINION_R, 12, 0.03), m.iron);
    g.position.set(side * (POST_X + 0.012 + PINION_R * 0.93), PINION_Y, POST_Z);
    group.add(g);
    box(group, 0.012, 0.012, 0.09, m.steel, g.position.x, PINION_Y, POST_Z - 0.04);
    return { g, side };
  });

  // ふた: 背の上端の蝶番で開く。内側に紙の絵を貼ってある。
  const lid = new Group();
  lid.position.set(0, BOX_H, -hd);
  group.add(lid);
  const lidDepth = hd + PARTITION_Z - 0.02;
  shade(box(lid, BOX_W, 0.035, lidDepth, m.boxRed, 0, 0.0175, lidDepth / 2));
  box(lid, BOX_W - 0.16, 0.004, lidDepth - 0.16, m.boxCream, 0, 0.036, lidDepth / 2);
  box(lid, BOX_W - 0.22, 0.006, lidDepth - 0.22, m.boxBlue, 0, 0.037, lidDepth / 2);
  const star = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 === 0 ? 0.2 : 0.085;
    if (i === 0) star.moveTo(r * Math.cos(a), r * Math.sin(a));
    else star.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const starMesh = new Mesh(new ExtrudeGeometry(star, { depth: 0.006, bevelEnabled: false }), m.gold);
  starMesh.rotation.x = -Math.PI / 2;
  starMesh.position.set(0, 0.039, lidDepth / 2);
  lid.add(starMesh);
  const inside = new Mesh(new PlaneGeometry(BOX_W - 0.06, lidDepth - 0.06),
    new MeshStandardMaterial({ map: paper, roughness: 0.85 }));
  inside.rotation.x = Math.PI / 2;
  inside.position.set(0, -0.001, lidDepth / 2);
  lid.add(inside);
  box(group, BOX_W * 0.9, 0.02, 0.02, m.gold, 0, BOX_H, -hd - 0.005);

  // ふたの支え: 側壁の軸と、ふたの金具を結ぶ二段の伸縮棒
  const stayPivot = (side: number) => new Vector3(side * (hw - WALL - 0.025), 0.4, -0.62);
  const stays = [-1, 1].map((side) => {
    cylinder(group, 0.014, 0.012, m.iron, stayPivot(side).x, 0.4, -0.62, 10, 'x');
    const outer = new Mesh(new CylinderGeometry(0.0085, 0.0085, 1, 8), m.brass);
    const inner = new Mesh(new CylinderGeometry(0.0055, 0.0055, 1, 8), m.steel);
    group.add(outer, inner);
    return { side, outer, inner };
  });

  const up = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  return {
    group,
    update(t: number) {
      const angle = motion.drumAngle(t);
      drum.rotation.x = -angle;
      for (const [lane, f] of followers.entries()) {
        const lift = armAt(motion.lanes[lane], t).follower * DRUM.pinHeight;
        const tipY = DRUM.y + DRUM.radius + ROLLER + lift - FOLLOWER_PIVOT_Y;
        const tipZ = DRUM.z - FOLLOWER_PIVOT_Z;
        up.set(0, tipY, tipZ);
        link(f.arm, a.set(0, 0, -0.02), b.copy(up));
        f.roller.position.set(0, tipY, tipZ);
        f.wire.position.y = FOLLOWER_PIVOT_Y + 0.1 - lift * 0.4;
      }
      const k = motion.key(t);
      key.rotation.x = k;
      spring.rotation.x = k * 0.5;
      const lift = motion.deck(t);
      for (const p of pinions) p.g.rotation.z = p.side * lift / PINION_R;
      const open = motion.lid(t);
      lid.rotation.x = -open;
      const fitting = 0.3;
      for (const s of stays) {
        const pivot = stayPivot(s.side);
        const end = new Vector3(s.side * (hw - WALL - 0.025), BOX_H + fitting * Math.sin(open), -hd + fitting * Math.cos(open));
        const dir = end.clone().sub(pivot).normalize();
        link(s.outer, pivot, pivot.clone().addScaledVector(dir, 0.37));
        link(s.inner, end, end.clone().addScaledVector(dir, -0.36));
      }
    },
  };
}
