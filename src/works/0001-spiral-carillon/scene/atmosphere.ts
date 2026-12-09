import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
} from 'three';
import { mulberry32 } from '../../../core/math';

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
