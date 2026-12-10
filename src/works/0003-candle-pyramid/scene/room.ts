import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { mulberry32 } from '../../../core/math';

/**
 * 金属の映り込み用の環境マップ: ろうそくの灯る暗い部屋 (暖色の低い明かりと、窓の青い夜)。
 */
export function createCandleEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const scene = new Scene();
  const domeGeo = new SphereGeometry(10, 32, 16);
  const domeMat = new ShaderMaterial({
    side: BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 ceiling = vec3(0.03, 0.02, 0.02);
        vec3 wall = vec3(0.22, 0.12, 0.06);
        vec3 table = vec3(0.12, 0.04, 0.03);
        vec3 c = h > 0.0 ? mix(wall, ceiling, smoothstep(0.0, 0.8, h)) : mix(wall, table, smoothstep(0.0, -0.4, h));
        // 窓 (奥の青い夜)
        float win = smoothstep(0.25, 0.2, abs(vDir.x)) * smoothstep(0.05, 0.12, h) * smoothstep(0.55, 0.45, h) * step(vDir.z, 0.0);
        c = mix(c, vec3(0.06, 0.09, 0.2), win);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new Mesh(domeGeo, domeMat));
  const glowGeo = new BoxGeometry(1, 1, 1);
  const glowMat = new MeshBasicMaterial({ color: 0xffb46a });
  glowMat.color.multiplyScalar(2.2);
  for (const [x, y, z, s] of [
    [3, 1, 2, 1.2],
    [-3, 1.2, 1, 1.0],
    [0, 0.8, 4, 1.4],
  ] as const) {
    const m = new Mesh(glowGeo, glowMat);
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    scene.add(m);
  }
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  domeGeo.dispose();
  domeMat.dispose();
  glowGeo.dispose();
  glowMat.dispose();
  return target;
}

/**
 * 部屋: テーブル (深い赤のクロス)、奥の壁、雪の降る窓。
 * 窓の外の雪だけは、夜空の星と同じく控えめな環境として ambientTime で降る (演奏とは関係しない)。
 */
export class Room {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: (MeshStandardMaterial | ShaderMaterial | MeshBasicMaterial)[] = [];
  private readonly snowMat: ShaderMaterial;
  private readonly wallMat: MeshStandardMaterial;

  constructor() {
    const track = <G extends BufferGeometry>(g: G) => (this.geos.push(g), g);
    const cloth = new MeshStandardMaterial({ color: 0x4a0f12, roughness: 0.9, metalness: 0 });
    const tableWood = new MeshStandardMaterial({ color: 0x2a160c, roughness: 0.6, metalness: 0 });
    this.wallMat = new MeshStandardMaterial({ color: 0x3a2618, roughness: 0.95, metalness: 0 });
    const frame = new MeshStandardMaterial({ color: 0x1c110a, roughness: 0.7, metalness: 0 });
    this.mats.push(cloth, tableWood, this.wallMat, frame);

    const table = new Mesh(track(new CircleGeometry(6.5, 64)), cloth);
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    this.group.add(table);
    const edge = new Mesh(track(new BoxGeometry(30, 0.4, 30)), tableWood);
    edge.position.y = -0.21;
    this.group.add(edge);

    const wall = new Mesh(track(new PlaneGeometry(40, 16)), this.wallMat);
    wall.position.set(0, 6, -7.5);
    this.group.add(wall);

    // 窓: 夜空の青と、外を降る雪
    const sky = new ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vec3 top = vec3(0.01, 0.015, 0.05);
          vec3 low = vec3(0.04, 0.07, 0.16);
          vec3 c = mix(low, top, vUv.y);
          // 雪の積もった遠くの屋根のかすかな明るさ
          c += vec3(0.05, 0.06, 0.09) * smoothstep(0.22, 0.0, vUv.y);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mats.push(sky);
    const winW = 4.2;
    const winH = 3.4;
    const winY = 3.6;
    const pane = new Mesh(track(new PlaneGeometry(winW, winH)), sky);
    pane.position.set(0, winY, -7.45);
    this.group.add(pane);
    const bar = (w: number, h: number, x: number, y: number) => {
      const m = new Mesh(track(new BoxGeometry(w, h, 0.12)), frame);
      m.position.set(x, y, -7.38);
      this.group.add(m);
    };
    bar(winW + 0.3, 0.15, 0, winY + winH / 2);
    bar(winW + 0.3, 0.2, 0, winY - winH / 2);
    bar(0.15, winH, -winW / 2, winY);
    bar(0.15, winH, winW / 2, winY);
    bar(0.08, winH, 0, winY);
    bar(winW, 0.08, 0, winY + 0.3);

    const rand = mulberry32(1818);
    const count = 380;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos.set([(rand() - 0.5) * winW, rand() * winH, -7.47 - rand() * 0.01], i * 3);
      seed[i] = rand();
    }
    const snowGeo = track(new BufferGeometry());
    snowGeo.setAttribute('position', new BufferAttribute(pos, 3));
    snowGeo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    this.snowMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uH: { value: winH }, uY0: { value: winY - winH / 2 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uH;
        uniform float uY0;
        attribute float aSeed;
        varying float vA;
        void main() {
          vec3 p = position;
          float speed = 0.18 + 0.22 * aSeed;
          p.y = uY0 + mod(p.y - uTime * speed, uH);
          p.x += sin(uTime * (0.4 + aSeed) + aSeed * 30.0) * 0.08;
          vA = 0.35 + 0.65 * aSeed;
          gl_PointSize = (1.2 + 2.2 * aSeed) * uPixelRatio;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(0.55, 0.6, 0.7) * a * vA, 1.0);
        }`,
    });
    this.mats.push(this.snowMat);
    const snow = new Points(snowGeo, this.snowMat);
    snow.frustumCulled = false;
    this.group.add(snow);
  }

  update(ambientTime: number, pixelRatio: number): void {
    this.snowMat.uniforms.uTime.value = ambientTime;
    this.snowMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
