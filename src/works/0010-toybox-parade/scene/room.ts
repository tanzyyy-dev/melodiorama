import {
  CanvasTexture, ConeGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry,
  RepeatWrapping, SphereGeometry, SpotLight, SRGBColorSpace, Vector2,
} from 'three';
import { box, cylinder } from './geometry';
import type { Materials } from './materials';

function wallpaper() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#34405a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#3c4a67';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#c9b27a';
  for (const [x, y] of [[32, 24], [96, 88]]) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? 7 : 3;
      ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    ctx.fill();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(9, 4);
  map.anisotropy = 4;
  return map;
}

/** 子ども部屋の卓・壁・電気スタンドと、動かないおもちゃ (積み木とまり) */
export function buildRoom(m: Materials, grain: CanvasTexture) {
  const group = new Group();
  const tableTop = new Mesh(new PlaneGeometry(9, 5.2), m.table);
  m.table.map = grain;
  tableTop.rotation.x = -Math.PI / 2;
  tableTop.position.set(0, 0, 0.3);
  tableTop.receiveShadow = true;
  group.add(tableTop);
  box(group, 9, 0.08, 0.08, m.walnut, 0, -0.04, 2.9);
  const paper = wallpaper();
  const wall = new Mesh(new PlaneGeometry(9, 4.6), new MeshStandardMaterial({ map: paper, roughness: 0.9 }));
  wall.position.set(0, 2.1, -2.3);
  wall.receiveShadow = true;
  group.add(wall);
  box(group, 9, 0.12, 0.04, m.walnut, 0, 0.06, -2.28);

  // 電気スタンド: 笠の中の電球が光源
  const lamp = new Group();
  lamp.position.set(-2.05, 0, -1.05);
  group.add(lamp);
  cylinder(lamp, 0.2, 0.05, m.brass, 0, 0.025, 0, 32).castShadow = true;
  cylinder(lamp, 0.018, 1.35, m.brass, 0, 0.7, 0, 12);
  const shadeShape = [new Vector2(0.34, 0), new Vector2(0.2, 0.32)];
  const shadeMesh = new Mesh(new LatheGeometry(shadeShape, 40), m.shade);
  shadeMesh.position.y = 1.18;
  lamp.add(shadeMesh);
  const bulb = new Mesh(new SphereGeometry(0.06, 16, 12), m.bulb);
  bulb.position.y = 1.25;
  lamp.add(bulb);
  const light = new SpotLight(0xffd9a0, 30, 0, 0.78, 0.55, 1.6);
  light.position.set(lamp.position.x, 1.24, lamp.position.z);
  light.target.position.set(0.15, 0.45, 0.1);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.02;
  group.add(light, light.target);

  // 積み木 (右手前) とまり (左手前)
  const blocks: [number, number, number, number, number][] = [
    [1.62, 0.06, 0.95, 0.12, 0.2], [1.8, 0.06, 1.0, 0.12, -0.25], [1.7, 0.18, 0.97, 0.12, 0.5],
    [1.98, 0.06, 0.72, 0.12, 0.1],
  ];
  const blockColors = [m.bars[0], m.bars[2], m.bars[4], m.bars[3]];
  for (const [i, [x, y, z, s, r]] of blocks.entries()) {
    const block = box(group, s, s, s, new MeshStandardMaterial({
      color: (blockColors[i].color.getHex()), roughness: 0.6,
    }), x, y, z);
    block.rotation.y = r;
    block.castShadow = true;
  }
  const ball = new Mesh(new SphereGeometry(0.16, 32, 20), new MeshStandardMaterial({ color: 0xd8433a, roughness: 0.45 }));
  ball.position.set(-1.75, 0.16, 0.95);
  ball.castShadow = true;
  group.add(ball);
  const stripe = new Mesh(new CylinderGeometry(0.1605, 0.1605, 0.07, 32, 1, true), new MeshStandardMaterial({
    color: 0xf2eee4, roughness: 0.45,
  }));
  stripe.position.copy(ball.position);
  stripe.rotation.z = 0.5;
  group.add(stripe);
  // 卓の上のこま (倒れて静止している)
  const top = new Mesh(new ConeGeometry(0.07, 0.12, 20), m.bars[5]);
  top.position.set(-1.35, 0.065, 1.25);
  top.rotation.z = 1.25;
  top.castShadow = true;
  group.add(top);

  return { group, light, shade: m.shade, dispose: () => paper.dispose() };
}
