import { Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import { RIPPLE_LIFE, type Ripple } from '../choreography';
import { MOON_POS, RING_R } from '../layout';
import { SKY_GLSL } from './sky';

export const MAX_RIPPLES = 12;

/**
 * 湖面。鏡のように静かで、光の雫が落ちたときだけ波紋が広がる。
 * 波紋の式は choreography.ts の rippleHeight と同じ (その傾きで月明かりと灯籠の光を映す)。
 * 湖面は深度を書かないので、あとから描く光の映り込み (上下反転した像) が水面に重なる。
 */
export class Water {
  readonly mesh: Mesh;
  private readonly geo = new PlaneGeometry(220, 220, 1, 1);
  private readonly mat: ShaderMaterial;
  private readonly rip = Array.from({ length: MAX_RIPPLES }, () => new Vector4());

  constructor() {
    this.mat = new ShaderMaterial({
      depthWrite: false,
      uniforms: {
        uT: { value: 0 },
        uRip: { value: this.rip },
        uCount: { value: 0 },
        uMoonPos: { value: MOON_POS.clone() },
        uMoonDir: { value: MOON_POS.clone().normalize() },
        uLevel: { value: 1 },
        uWarm: { value: 0 },
        uRingR: { value: RING_R },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        #define MAX_RIPPLES ${MAX_RIPPLES}
        #define LIFE ${RIPPLE_LIFE.toFixed(1)}
        uniform float uT;
        uniform vec4 uRip[MAX_RIPPLES];
        uniform int uCount;
        uniform vec3 uMoonPos;
        uniform vec3 uMoonDir;
        uniform float uLevel;
        uniform float uWarm;
        uniform float uRingR;
        varying vec3 vWorld;
        ${SKY_GLSL}
        void main() {
          vec3 p = vWorld;
          float d = max(length(p.xz), 1e-3);
          // 波紋の傾き (半径方向の微分)
          float slope = 0.0;
          for (int i = 0; i < MAX_RIPPLES; i++) {
            if (i >= uCount) break;
            vec4 r = uRip[i];
            float age = uT - r.x;
            if (age <= 0.0 || age > LIFE) continue;
            float x = d - r.y * age;
            float w = r.z * 0.8;
            float env = exp(-age / 2.4) * exp(-r.y * age / 4.0) * smoothstep(0.0, 0.08, age);
            float k = 6.2831853 / r.z;
            float g = exp(-(x * x) / (w * w));
            slope += r.w * env * g * (-2.0 * x / (w * w) * cos(k * x) - k * sin(k * x));
          }
          vec3 n = normalize(vec3(-slope * p.x / d, 1.0, -slope * p.z / d));
          vec3 V = normalize(cameraPosition - p);
          vec3 R = reflect(-V, n);
          R.y = abs(R.y);
          float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
          vec3 col = vec3(0.003, 0.005, 0.012);
          col += skyColor(R, uMoonDir) * (0.2 + 0.8 * fres);
          // 月の映り込み (円盤と、水面のゆらぎでにじむ光の道)
          vec3 toMoon = normalize(uMoonPos - p);
          float m = max(dot(R, toMoon), 0.0);
          // 静かな水面のかすかなさざなみで、月の像は横縞にほどける
          float band = 0.55 + 0.45 * sin(p.z * 7.0 + sin(p.x * 1.3) * 1.5);
          col += vec3(1.0, 0.95, 0.85) * (smoothstep(0.9982, 0.9990, m) * 0.07 * band + pow(m, 400.0) * 0.03);
          // 波紋の山と谷が月明かり (青白) と灯籠の灯 (暖色) を映す
          float glint = clamp(abs(slope) * 2.2, 0.0, 1.0);
          float nearRing = exp(-pow((d - uRingR) / 1.6, 2.0));
          col += glint * (vec3(0.30, 0.38, 0.62) * 0.4 + vec3(1.0, 0.55, 0.22) * uWarm * nearRing * 0.5);
          // 遠くは夜の靄に溶ける
          float fog = smoothstep(18.0, 70.0, length(p - cameraPosition));
          col = mix(col, skyColor(vec3(0.0, 0.02, -1.0), uMoonDir) * 0.8, fog * 0.6);
          gl_FragColor = vec4(col * uLevel, 1.0);
        }`,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = -5;
  }

  update(t: number, ripples: readonly Ripple[], level: number, warm: number): void {
    const n = Math.min(MAX_RIPPLES, ripples.length);
    for (let i = 0; i < n; i++) {
      const r = ripples[i];
      this.rip[i].set(r.t0, r.speed, r.wavelength, r.amp);
    }
    this.mat.uniforms.uCount.value = n;
    this.mat.uniforms.uT.value = t;
    this.mat.uniforms.uLevel.value = level;
    this.mat.uniforms.uWarm.value = warm;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
