import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
} from 'three';
import { mulberry32 } from '../../../core/audio/reverb';
import { lastIndexAtOrBefore } from '../../../core/timeline/types';
import { strikePoint } from '../layout';
import { glowColor } from './materials';

/** 夜の空 (グラデーション) と星 */
export class Sky {
  readonly group = new Group();
  private readonly domeGeo = new SphereGeometry(80, 32, 16);
  private readonly domeMat: ShaderMaterial;
  private readonly starGeo = new BufferGeometry();
  private readonly starMat: ShaderMaterial;

  constructor() {
    this.domeMat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { uLevel: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 ground = vec3(0.010, 0.010, 0.016);
          vec3 horizon = vec3(0.060, 0.050, 0.110);
          vec3 zenith = vec3(0.012, 0.022, 0.065);
          vec3 c = h < 0.0 ? mix(horizon, ground, smoothstep(0.0, -0.25, h))
                           : mix(horizon, zenith, smoothstep(0.0, 0.6, h));
          gl_FragColor = vec4(c * (0.55 + 0.45 * uLevel), 1.0);
        }`,
    });
    const dome = new Mesh(this.domeGeo, this.domeMat);
    dome.renderOrder = -10;
    this.group.add(dome);

    const rand = mulberry32(1722);
    const count = 900;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = rand();
      const y = 0.05 + Math.pow(u, 0.7) * 0.95;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 70, y * 70, Math.sin(a) * r * 70], i * 3);
      seed[i] = rand() * 100;
      size[i] = 0.6 + Math.pow(rand(), 4) * 2.4;
    }
    this.starGeo.setAttribute('position', new BufferAttribute(pos, 3));
    this.starGeo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    this.starGeo.setAttribute('aSize', new BufferAttribute(size, 1));
    this.starMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute float aSeed;
        attribute float aSize;
        varying float vTw;
        void main() {
          vTw = 0.55 + 0.45 * sin(uTime * (0.6 + fract(aSeed) * 1.4) + aSeed);
          gl_PointSize = aSize * uPixelRatio * 1.6;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vTw;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(d));
          gl_FragColor = vec4(vec3(0.75, 0.82, 1.0) * a * vTw * 0.9, 1.0);
        }`,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const stars = new Points(this.starGeo, this.starMat);
    stars.frustumCulled = false;
    this.group.add(stars);
  }

  update(ambientTime: number, level: number, pixelRatio: number): void {
    this.domeMat.uniforms.uLevel.value = level;
    this.starMat.uniforms.uTime.value = ambientTime;
    this.starMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  dispose(): void {
    this.domeGeo.dispose();
    this.domeMat.dispose();
    this.starGeo.dispose();
    this.starMat.dispose();
  }
}

/** 床: 中心から暗闇へ溶けていく円盤 */
export class Floor {
  readonly mesh: Mesh;
  private readonly texture: Texture;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#bbbbbb');
      grad.addColorStop(1, '#000000');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
    }
    this.texture = new CanvasTexture(canvas);
    const mat = new MeshStandardMaterial({
      color: 0x15121a,
      roughness: 0.62,
      metalness: 0.2,
      alphaMap: this.texture,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new Mesh(new CircleGeometry(9, 96), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = -5;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.texture.dispose();
  }
}

/** 塔のまわりを漂う光の塵 */
export class Dust {
  readonly points: Points;
  private readonly material: ShaderMaterial;

  constructor(count: number) {
    const rand = mulberry32(846);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 0.3 + Math.sqrt(rand()) * 2.6;
      pos.set([Math.cos(a) * r, rand() * 5.6, Math.sin(a) * r], i * 3);
      seed[i] = rand() * 100;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    this.material = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLevel: { value: 1 }, uPixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute float aSeed;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.02 + fract(aSeed) * 0.03), 5.6);
          p.x += sin(uTime * 0.13 + aSeed) * 0.18;
          p.z += cos(uTime * 0.11 + aSeed * 1.3) * 0.18;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.0 + fract(aSeed * 7.0) * 2.0) * uPixelRatio * (8.0 / -mv.z);
          vA = (0.35 + 0.65 * sin(uTime * 0.7 + aSeed * 3.0) * 0.5 + 0.5) * smoothstep(0.0, 0.6, p.y) * smoothstep(5.6, 4.8, p.y);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying float vA;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * a * vA * 0.35 * uLevel, 1.0);
        }`,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.points = new Points(geo, this.material);
    this.points.frustumCulled = false;
  }

  update(ambientTime: number, level: number, pixelRatio: number): void {
    const u = this.material.uniforms;
    u.uTime.value = ambientTime;
    u.uLevel.value = level;
    u.uPixelRatio.value = pixelRatio;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/** 打撃の瞬間に打点からはじける光 */
export class Sparks {
  readonly points: Points;
  private readonly material: ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly age: Float32Array;
  private readonly color: Float32Array;
  private readonly geo = new BufferGeometry();
  private readonly hitPos: Float32Array;
  private readonly hitColor: Float32Array;
  private static readonly MAX = 24;
  private static readonly LIFE = 0.45;

  constructor(
    private readonly hitTimes: number[],
    hitMidis: number[],
    private readonly hitVel: number[],
  ) {
    const max = Sparks.MAX;
    this.pos = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.hitPos = new Float32Array(hitMidis.length * 3);
    this.hitColor = new Float32Array(hitMidis.length * 3);
    hitMidis.forEach((m, i) => {
      const p = strikePoint(m);
      this.hitPos.set([p.x, p.y + 0.01, p.z], i * 3);
      const c = glowColor(m).lerp(new Color(1, 1, 1), 0.35);
      this.hitColor.set([c.r, c.g, c.b], i * 3);
    });
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aAge', new BufferAttribute(this.age, 1));
    this.geo.setAttribute('aColor', new BufferAttribute(this.color, 3));
    this.material = new ShaderMaterial({
      uniforms: { uPixelRatio: { value: 1 }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float uPixelRatio;
        uniform float uScale;
        attribute float aAge;
        attribute vec3 aColor;
        varying float vA;
        varying vec3 vColor;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float u = clamp(aAge, 0.0, 1.0);
          gl_PointSize = (10.0 + 60.0 * sqrt(u)) * uPixelRatio * uScale / -mv.z;
          vA = aAge < 0.0 ? 0.0 : (1.0 - u) * (1.0 - u);
          vColor = aColor;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying vec3 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float ring = smoothstep(1.0, 0.75, r) * smoothstep(0.35, 0.8, r);
          float core = smoothstep(0.5, 0.0, r);
          gl_FragColor = vec4(vColor * (ring * 0.9 + core * 1.6) * vA, 1.0);
        }`,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.points = new Points(this.geo, this.material);
    this.points.frustumCulled = false;
  }

  update(t: number, pixelRatio: number, scale: number): void {
    const last = lastIndexAtOrBefore(this.hitTimes, t);
    let n = 0;
    for (let i = last; i >= 0 && n < Sparks.MAX; i--) {
      const age = t - this.hitTimes[i];
      if (age > Sparks.LIFE) break;
      this.pos.set(this.hitPos.subarray(i * 3, i * 3 + 3), n * 3);
      const c = this.hitColor.subarray(i * 3, i * 3 + 3);
      const v = this.hitVel[i];
      this.color.set([c[0] * v, c[1] * v, c[2] * v], n * 3);
      this.age[n] = age / Sparks.LIFE;
      n++;
    }
    for (let i = n; i < Sparks.MAX; i++) this.age[i] = -1;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAge.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.material.uniforms.uPixelRatio.value = pixelRatio;
    this.material.uniforms.uScale.value = scale;
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}
