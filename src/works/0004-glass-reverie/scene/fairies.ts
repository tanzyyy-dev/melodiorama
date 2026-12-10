import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Choreography } from '../choreography';
import { fairyColor } from './fairyLight';

/**
 * 光の妖精: 明るい芯と暈 (かさ)、羽ばたく 2 対の透けた羽。カメラに正対する四角形 1 枚で描く。
 * 明るさは choreography の fairyGlow (グラスの響きと同じ式)。
 */
export class Fairies {
  readonly mesh: Mesh;
  private readonly geo = new InstancedBufferGeometry();
  private readonly mat: ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly misc: Float32Array;
  private readonly colors: Vector3[];
  private readonly tmp = new Vector3();

  constructor(private readonly choreo: Choreography) {
    const quad = new PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    const n = choreo.fairies.length;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.misc = new Float32Array(n * 2);
    const attr = (a: Float32Array, k: number) => new InstancedBufferAttribute(a, k).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('iPos', attr(this.pos, 3));
    this.geo.setAttribute('iColor', attr(this.col, 3));
    this.geo.setAttribute('iMisc', attr(this.misc, 2));
    this.geo.instanceCount = n;
    this.colors = choreo.fairies.map((f) => fairyColor(f.pool, f.rank));
    this.mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 iPos;
        attribute vec3 iColor;
        attribute vec2 iMisc;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vFlap;
        void main() {
          float size = iMisc.x;
          vColor = iColor;
          vFlap = iMisc.y;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          mv.xy += position.xy * size;
          vUv = uv;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vFlap;
        float wing(vec2 p, vec2 c, float ang, vec2 ab) {
          vec2 q = p - c;
          float s = sin(ang), co = cos(ang);
          q = vec2(co * q.x + s * q.y, -s * q.x + co * q.y) / ab;
          float r = dot(q, q);
          // 縁がわずかに明るい、透けた羽
          return smoothstep(1.0, 0.75, r) * (0.35 + 0.65 * smoothstep(0.35, 0.95, r));
        }
        void main() {
          vec2 d = vUv * 2.0 - 1.0;
          float r2 = dot(d, d);
          float core = exp(-r2 * 90.0);
          float halo = exp(-r2 * 9.0) * 0.28 + exp(-r2 * 2.5) * 0.06;
          float open = 0.35 + 0.65 * abs(sin(vFlap));
          vec2 p = vec2(abs(d.x) / open, d.y);
          float w = wing(p, vec2(0.3, 0.14), 0.5, vec2(0.28, 0.15)) + 0.8 * wing(p, vec2(0.24, -0.1), -0.45, vec2(0.2, 0.1));
          float a = core * 2.2 + halo + w * 0.16;
          a *= smoothstep(1.0, 0.85, sqrt(r2));
          gl_FragColor = vec4(vColor * a, 1.0);
        }`,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  update(t: number, ambientTime: number): void {
    const { fairies } = this.choreo;
    for (let i = 0; i < fairies.length; i++) {
      const f = fairies[i];
      const p = this.choreo.fairyPosition(f, t, this.tmp);
      this.pos.set([p.x, p.y, p.z], i * 3);
      const g = this.choreo.fairyGlow(f, t);
      const c = this.colors[i];
      const k = 0.25 + 1.4 * g;
      this.col.set([c.x * k, c.y * k, c.z * k], i * 3);
      this.misc[i * 2] = 0.24 + 0.08 * g;
      // 羽ばたき (環境演出の時刻)
      this.misc[i * 2 + 1] = ambientTime * 13 + i * 1.7;
    }
    for (const name of ['iPos', 'iColor', 'iMisc']) (this.geo.getAttribute(name) as InstancedBufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
