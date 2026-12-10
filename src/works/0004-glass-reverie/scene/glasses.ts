import {
  BufferAttribute,
  type BufferGeometry,
  CircleGeometry,
  CustomBlending,
  DoubleSide,
  FrontSide,
  LatheGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Choreography } from '../choreography';
import { BOWL_BASE, FINIAL_R, FINIAL_Y, GOBLET_FOOT, GOBLET_STEM, profileRadius, type Glass } from '../layout';
import { FAIRY_LIGHT_GLSL, type FairyLights } from './fairyLight';

/**
 * グラスと水。
 * ・ガラス: 縁で強まる映り込み (フレネル) と、妖精の光の鏡面反射のハイライトだけで描く
 *   (0003 のスノードームと同じく、環境マップの映り込みは使わない)
 * ・水: グラスの内側の、水のかさまでの部分。妖精の光でほのかに照らされる
 * ・水面: こすられている間だけ、縁の振動が水面にさざ波を立てる。縁の振動は 2 つの腹と 2 つの節を
 *   持ち (楕円に揺れる)、その向きはこする位置とともに回るので、さざ波の模様もこする妖精を追って回る
 */

/** 外側の形 (縁の半径 1、内側の底を y = 0 とする) */
function gobletProfile(depth: number): Vector2[] {
  const foot = -(GOBLET_STEM + GOBLET_FOOT);
  const pts = [
    new Vector2(0.001, foot),
    new Vector2(0.6, foot),
    new Vector2(0.64, foot + 0.012),
    new Vector2(0.58, foot + 0.028),
    new Vector2(0.14, foot + 0.06),
    new Vector2(0.055, foot + 0.14),
    new Vector2(0.042, -0.5),
    new Vector2(0.05, -0.16),
    new Vector2(0.1, -0.07),
  ];
  const t = 0.04;
  for (let i = 1; i <= 24; i++) {
    const y = -t + ((depth + t) * i) / 24;
    const r = profileRadius(y + t, depth + t);
    if (r > 0.16) pts.push(new Vector2(r, y));
  }
  pts.push(new Vector2(0.992, depth + 0.006), new Vector2(0.975, depth - 0.02));
  return pts;
}

function bowlProfile(depth: number, base: number): Vector2[] {
  const pts = [new Vector2(0.001, -base), new Vector2(0.4, -base), new Vector2(0.45, -base + 0.012)];
  for (let i = 1; i <= 24; i++) {
    const y = -base + ((depth + base) * i) / 24;
    const r = profileRadius(y + base, depth + base);
    if (r > 0.47) pts.push(new Vector2(r, y));
  }
  pts.push(new Vector2(0.99, depth + 0.008), new Vector2(0.965, depth - 0.03));
  return pts;
}

const GLASS_VERT = /* glsl */ `
  varying vec3 vW;
  varying vec3 vN;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

function glassMaterial(lights: FairyLights): ShaderMaterial {
  return new ShaderMaterial({
    defines: lights.defines,
    uniforms: { ...lights.uniforms, uNight: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    vertexShader: GLASS_VERT,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec3 vW;
      varying vec3 vN;
      ${FAIRY_LIGHT_GLSL}
      void main() {
        vec3 v = normalize(cameraPosition - vW);
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float facing = abs(dot(v, n));
        float fres = pow(1.0 - facing, 3.0);
        vec3 night = vec3(0.09, 0.115, 0.19) * uNight;
        vec3 lit = fairyDiffuse(vW, n);
        vec3 col = fres * (night + 0.55 * lit) + 0.025 * lit + 1.3 * fairySpecular(vW, n, v, 220.0);
        gl_FragColor = vec4(col, 0.02 + 0.24 * fres);
      }
    `,
  });
}

function waterBodyMaterial(lights: FairyLights): ShaderMaterial {
  return new ShaderMaterial({
    defines: lights.defines,
    uniforms: { ...lights.uniforms },
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    vertexShader: GLASS_VERT,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      varying vec3 vN;
      ${FAIRY_LIGHT_GLSL}
      void main() {
        vec3 v = normalize(cameraPosition - vW);
        vec3 n = normalize(vN);
        float facing = abs(dot(v, n));
        vec3 tint = vec3(0.45, 0.68, 0.8);
        vec3 lit = fairyDiffuse(vW, n);
        vec3 col = tint * (0.035 + 0.5 * lit) * (0.6 + 0.6 * (1.0 - facing));
        gl_FragColor = vec4(col, 0.2 + 0.25 * (1.0 - facing));
      }
    `,
  });
}

function surfaceMaterial(lights: FairyLights, glassCount: number): ShaderMaterial {
  return new ShaderMaterial({
    defines: { ...lights.defines, GLASS_COUNT: glassCount },
    uniforms: {
      ...lights.uniforms,
      uT: { value: 0 },
      uLevel: { value: new Float32Array(glassCount) },
      uAngle: { value: new Float32Array(glassCount) },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute float aGlass;
      attribute vec4 aCenter;
      uniform float uLevel[GLASS_COUNT];
      uniform float uAngle[GLASS_COUNT];
      varying vec3 vW;
      varying vec4 vCenter;
      varying float vLevel;
      varying float vAngle;
      void main() {
        int i = int(aGlass + 0.5);
        vLevel = uLevel[i];
        vAngle = uAngle[i];
        vCenter = aCenter;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uT;
      varying vec3 vW;
      varying vec4 vCenter;
      varying float vLevel;
      varying float vAngle;
      ${FAIRY_LIGHT_GLSL}
      void main() {
        vec2 d = vW.xz - vCenter.xz;
        float r = length(d);
        float rho = clamp(r / vCenter.w, 0.0, 1.0);
        vec2 radial = d / max(r, 1e-5);
        float th = atan(d.y, d.x);
        // 縁の楕円振動 (腹 2 つ) が送り出す、内向きのさざ波
        float lobes = cos(2.0 * (th - vAngle));
        float k = 34.0;
        float env = exp(-(1.0 - rho) / 0.28) * lobes * lobes;
        float slope = 0.5 * vLevel * env * cos(k * (1.0 - rho) - 22.0 * uT);
        vec3 n = normalize(vec3(radial.x * slope, 1.0, radial.y * slope));
        vec3 v = normalize(cameraPosition - vW);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 lit = fairyDiffuse(vW, n);
        vec3 spec = fairySpecular(vW, n, v, 420.0);
        vec3 col = vec3(0.45, 0.68, 0.8) * 0.05 * lit + fres * vec3(0.05, 0.07, 0.12) + 1.6 * spec;
        // 縁の近くのメニスカス (水がガラスに這い上がる所) の明るい線
        col += smoothstep(0.94, 1.0, rho) * 0.25 * lit;
        gl_FragColor = vec4(col, 0.22 + 0.5 * fres);
      }
    `,
  });
}

export class Glasses {
  readonly shells: Mesh;
  readonly water: Mesh;
  readonly surfaces: Mesh;
  readonly finial: Mesh;
  private readonly surfaceMat: ShaderMaterial;
  private readonly glassMat: ShaderMaterial;

  constructor(
    private readonly glasses: readonly Glass[],
    private readonly choreo: Choreography,
    lights: FairyLights,
  ) {
    const shellGeos: BufferGeometry[] = [];
    const waterGeos: BufferGeometry[] = [];
    const surfGeos: BufferGeometry[] = [];
    for (const g of glasses) {
      const depth = g.depth / g.radius;
      const prof = g.kind === 'goblet' ? gobletProfile(depth) : bowlProfile(depth, BOWL_BASE);
      const shell = new LatheGeometry(prof, g.kind === 'goblet' ? 40 : 64);
      shell.scale(g.radius, g.radius, g.radius).translate(g.x, g.bottomY, g.z);
      shellGeos.push(shell);

      // 水: 内側の形に沿って、水のかさまで
      const h = g.fill * depth;
      const wp: Vector2[] = [new Vector2(0.001, 0.002)];
      for (let i = 1; i <= 16; i++) {
        const y = (h * i) / 16;
        wp.push(new Vector2(profileRadius(y, depth) * 0.965, y));
      }
      const body = new LatheGeometry(wp, 40);
      body.scale(g.radius, g.radius, g.radius).translate(g.x, g.bottomY, g.z);
      waterGeos.push(body);

      const sr = profileRadius(h, depth) * 0.965 * g.radius;
      const surf = new CircleGeometry(sr, 48).rotateX(-Math.PI / 2).translate(g.x, g.bottomY + h * g.radius, g.z);
      const n = surf.getAttribute('position').count;
      surf.setAttribute('aGlass', new BufferAttribute(new Float32Array(n).fill(g.index), 1));
      const c = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) c.set([g.x, g.bottomY + h * g.radius, g.z, sr], i * 4);
      surf.setAttribute('aCenter', new BufferAttribute(c, 4));
      surfGeos.push(surf);
    }
    const merge = (list: BufferGeometry[]) => {
      const m = mergeGeometries(list);
      for (const g of list) g.dispose();
      return m;
    };
    this.glassMat = glassMaterial(lights);
    this.shells = new Mesh(merge(shellGeos), this.glassMat);
    this.water = new Mesh(merge(waterGeos), waterBodyMaterial(lights));
    this.surfaceMat = surfaceMaterial(lights, glasses.length);
    this.surfaces = new Mesh(merge(surfGeos), this.surfaceMat);
    this.finial = new Mesh(new SphereGeometry(FINIAL_R, 32, 16).translate(0, FINIAL_Y, 0), this.glassMat);
    this.water.renderOrder = 2;
    this.surfaces.renderOrder = 3;
    this.shells.renderOrder = 4;
    this.finial.renderOrder = 4;
    for (const m of [this.shells, this.water, this.surfaces, this.finial]) m.frustumCulled = false;
  }

  update(t: number, night: number): void {
    const lv = this.surfaceMat.uniforms.uLevel.value as Float32Array;
    const an = this.surfaceMat.uniforms.uAngle.value as Float32Array;
    for (const g of this.glasses) {
      lv[g.index] = this.choreo.glassLevel(g.index, t);
      an[g.index] = this.choreo.glassAngle(g.index, t);
    }
    this.surfaceMat.uniforms.uT.value = t;
    this.glassMat.uniforms.uNight.value = night;
  }

  dispose(): void {
    for (const m of [this.shells, this.water, this.surfaces, this.finial]) {
      m.geometry.dispose();
    }
    this.glassMat.dispose();
    (this.water.material as ShaderMaterial).dispose();
    this.surfaceMat.dispose();
  }
}
