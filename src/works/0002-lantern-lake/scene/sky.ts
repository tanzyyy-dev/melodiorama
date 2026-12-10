import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  type Camera,
} from 'three';
import { mulberry32 } from '../../../core/math';
import { MOON_POS, MOON_R } from '../layout';

/** 空の色 (湖面の反射でも同じ式を使う) */
export const SKY_GLSL = /* glsl */ `
  vec3 skyColor(vec3 dir, vec3 moonDir) {
    float h = dir.y;
    vec3 horizon = vec3(0.022, 0.026, 0.062);
    vec3 zenith = vec3(0.002, 0.004, 0.016);
    vec3 c = mix(horizon, zenith, smoothstep(0.0, 0.55, max(h, 0.0)));
    // 月のまわりの薄明かり
    float m = max(dot(dir, moonDir), 0.0);
    c += vec3(0.06, 0.07, 0.11) * pow(m, 60.0) + vec3(0.012, 0.015, 0.03) * pow(m, 8.0);
    return c;
  }
`;

/** 夜空・遠景の星・月・月の光の柱 */
export class Sky {
  readonly group = new Group();
  private readonly domeGeo = new SphereGeometry(90, 32, 16);
  private readonly domeMat: ShaderMaterial;
  private readonly starGeo = new BufferGeometry();
  private readonly starMat: ShaderMaterial;
  private readonly moonGeo = new PlaneGeometry(1, 1);
  private readonly moonMat: ShaderMaterial;
  private readonly moon: Mesh;
  private readonly beamGeo = new PlaneGeometry(1, 1, 1, 8);
  private readonly beamMat: ShaderMaterial;
  private readonly beam: Mesh;

  constructor() {
    const moonDir = MOON_POS.clone().normalize();
    this.domeMat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { uLevel: { value: 1 }, uMoonDir: { value: moonDir } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        uniform vec3 uMoonDir;
        varying vec3 vDir;
        ${SKY_GLSL}
        void main() {
          vec3 c = skyColor(normalize(vDir), uMoonDir);
          gl_FragColor = vec4(c * uLevel, 1.0);
        }`,
    });
    const dome = new Mesh(this.domeGeo, this.domeMat);
    dome.renderOrder = -10;
    this.group.add(dome);

    // 遠景の星 (空の上半分)。夜空の星だけは控えめな環境としてまたたく
    const rand = mulberry32(1888);
    const count = 1100;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const y = 0.04 + Math.pow(rand(), 0.8) * 0.96;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 80, y * 80, Math.sin(a) * r * 80], i * 3);
      seed[i] = rand() * 100;
      size[i] = 0.5 + Math.pow(rand(), 5) * 2.2;
    }
    this.starGeo.setAttribute('position', new BufferAttribute(pos, 3));
    this.starGeo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    this.starGeo.setAttribute('aSize', new BufferAttribute(size, 1));
    this.starMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uLevel: { value: 1 }, uMoonDir: { value: moonDir } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelRatio;
        uniform vec3 uMoonDir;
        attribute float aSeed;
        attribute float aSize;
        varying float vTw;
        void main() {
          vTw = 0.6 + 0.4 * sin(uTime * (0.5 + fract(aSeed) * 1.2) + aSeed);
          // 月の近くの星は月明かりで見えにくい
          vTw *= 1.0 - 0.85 * smoothstep(0.93, 0.995, dot(normalize(position), uMoonDir));
          gl_PointSize = aSize * uPixelRatio * 1.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying float vTw;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(d));
          gl_FragColor = vec4(vec3(0.75, 0.82, 1.0) * a * vTw * 0.8 * uLevel, 1.0);
        }`,
    });
    const stars = new Points(this.starGeo, this.starMat);
    stars.renderOrder = -9;
    stars.frustumCulled = false;
    this.group.add(stars);

    // 月: 柔らかな縁と淡い模様を持つ円盤と、そのまわりの暈
    this.moonMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uLevel: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          // 四角形は月の直径の 4 倍。中心から 0.125 までが月の円盤
          vec2 d = (vUv - 0.5) * 4.0;
          float r = length(d);
          float disc = smoothstep(1.0, 0.97, r);
          float limb = sqrt(max(0.0, 1.0 - r * r));
          float maria = noise(d * 2.2 + 3.0) * 0.6 + noise(d * 5.0) * 0.4;
          vec3 moon = vec3(1.0, 0.97, 0.88) * (0.78 + 0.22 * limb) * (1.0 - 0.22 * smoothstep(0.45, 0.75, maria));
          float halo = exp(-max(r - 1.0, 0.0) * 3.0) * 0.18 * (1.0 - disc);
          vec3 c = moon * disc * 0.62 + vec3(0.30, 0.34, 0.50) * halo;
          gl_FragColor = vec4(c * uLevel, max(disc, halo));
        }`,
    });
    this.moon = new Mesh(this.moonGeo, this.moonMat);
    this.moon.position.copy(MOON_POS);
    this.moon.scale.setScalar(MOON_R * 4);
    this.moon.renderOrder = -8;
    this.group.add(this.moon);

    // 月の光の柱: 湖の中心に降りる、縦に細い光。雫はこの中を降りる
    this.beamMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uLevel: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec2 vUv;
        void main() {
          float x = (vUv.x - 0.5) * 2.0;
          float across = exp(-x * x * 9.0);
          // 上ほど淡く、水面の近くで少し明るい
          float along = mix(1.0, 0.0, smoothstep(0.0, 1.0, vUv.y)) + 0.6 * exp(-vUv.y * 30.0);
          float a = across * along * uLevel;
          gl_FragColor = vec4(vec3(0.45, 0.55, 0.85) * a * 0.12, 1.0);
        }`,
    });
    this.beam = new Mesh(this.beamGeo, this.beamMat);
    this.beam.scale.set(0.7, 14, 1);
    this.beam.position.set(0, 7, 0);
    this.beam.renderOrder = 4;
    this.group.add(this.beam);
  }

  /** level: 夜の明るさ。beam: 月の光の柱の強さ */
  update(camera: Camera, ambientTime: number, level: number, beam: number, pixelRatio: number): void {
    this.domeMat.uniforms.uLevel.value = 0.75 + 0.25 * level;
    this.starMat.uniforms.uTime.value = ambientTime;
    this.starMat.uniforms.uPixelRatio.value = pixelRatio;
    this.starMat.uniforms.uLevel.value = 0.8 + 0.2 * level;
    this.moonMat.uniforms.uLevel.value = 0.75 + 0.25 * level;
    this.moon.quaternion.copy(camera.quaternion);
    this.beamMat.uniforms.uLevel.value = beam;
    // 光の柱は縦軸のまわりだけ回してカメラに向ける
    this.beam.rotation.set(0, Math.atan2(camera.position.x, camera.position.z), 0);
    this.beam.visible = beam > 0.002;
  }

  dispose(): void {
    this.domeGeo.dispose();
    this.domeMat.dispose();
    this.starGeo.dispose();
    this.starMat.dispose();
    this.moonGeo.dispose();
    this.moonMat.dispose();
    this.beamGeo.dispose();
    this.beamMat.dispose();
  }
}
