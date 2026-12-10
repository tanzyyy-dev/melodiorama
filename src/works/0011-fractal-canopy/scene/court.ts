import {
  BufferAttribute, BufferGeometry, CircleGeometry, Group, Mesh, MeshStandardMaterial, Points, PointsMaterial,
  SpotLight, type Texture,
} from 'three';
import { mulberry32 } from '../../../core/math';

/**
 * 夜の中庭の石の床。光は上の天窓から差す月明かり (左上のスポット) と、室内の明かりの照り返しだけ。
 */
export function buildCourt(stone: Texture) {
  const group = new Group();
  const floorMat = new MeshStandardMaterial({ color: 0x5f5c57, roughness: 0.9, map: stone });
  stone.repeat.set(5, 5);
  const floor = new Mesh(new CircleGeometry(9, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // 夜空の星 (動かない、控えめな背景)
  const rand = mulberry32(1694);
  const stars = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) {
    const y = 0.08 + rand() ** 0.8 * 0.92;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    stars.set([Math.cos(a) * r * 40, y * 40, Math.sin(a) * r * 40], i * 3);
  }
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new BufferAttribute(stars, 3));
  const starMaterial = new PointsMaterial({ color: 0xb8c4e0, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 });
  group.add(new Points(starGeometry, starMaterial));

  const key = new SpotLight(0xdfe6ff, 85, 18, 0.5, 0.6, 1.6);
  key.position.set(-2.6, 7.2, 3.4);
  key.target.position.set(0, 2.1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 14;
  group.add(key, key.target);
  const warm = new SpotLight(0xffc98a, 40, 12, 0.7, 0.8, 1.6);
  warm.position.set(2.8, 1.4, 3.2);
  warm.target.position.set(0, 1.8, 0);
  group.add(warm, warm.target);
  return {
    group, key, warm,
    dispose() {
      floorMat.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      key.dispose();
      warm.dispose();
    },
  };
}
