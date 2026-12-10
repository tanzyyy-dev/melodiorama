import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { MOTE_FLIGHT, type Choreography } from '../choreography';
import { GLOW_PROFILE } from './glow';
import { lanternColor } from './lanterns';

/**
 * 灯籠を離れて空へ昇り、星になる光。
 * 道筋は choreography.ts の motePosition と同じ式をシェーダで計算する (音楽時刻 uT の関数)。
 * 曲が進むほど夜空に星が増え、終わるころには曲の和音の数だけの星が月のまわりに残る。
 */
export class Motes {
  readonly mesh: Mesh;
  readonly mirror: Mesh;
  private readonly geo = new InstancedBufferGeometry();
  private readonly mats: ShaderMaterial[];

  constructor(choreo: Choreography) {
    const quad = new PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    const n = choreo.motes.length;
    const from = new Float32Array(n * 3);
    const via = new Float32Array(n * 3);
    const to = new Float32Array(n * 3);
    const depart = new Float32Array(n);
    const color = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    choreo.motes.forEach((m, i) => {
      from.set([m.from.x, m.from.y, m.from.z], i * 3);
      via.set([m.via.x, m.via.y, m.via.z], i * 3);
      to.set([m.to.x, m.to.y, m.to.z], i * 3);
      depart[i] = m.depart;
      const c = lanternColor(choreo.lanterns.register(m.note.midi));
      const v = 0.6 + 0.6 * m.note.velocity;
      color.set([c.r * v, c.g * v, c.b * v], i * 3);
      seed[i] = (i * 0.618034) % 1;
    });
    this.geo.setAttribute('iFrom', new InstancedBufferAttribute(from, 3));
    this.geo.setAttribute('iVia', new InstancedBufferAttribute(via, 3));
    this.geo.setAttribute('iTo', new InstancedBufferAttribute(to, 3));
    this.geo.setAttribute('iDepart', new InstancedBufferAttribute(depart, 1));
    this.geo.setAttribute('iColor', new InstancedBufferAttribute(color, 3));
    this.geo.setAttribute('iSeed', new InstancedBufferAttribute(seed, 1));
    this.geo.instanceCount = n;
    this.mats = [moteMaterial(false), moteMaterial(true)];
    this.mesh = new Mesh(this.geo, this.mats[0]);
    this.mirror = new Mesh(this.geo, this.mats[1]);
    for (const m of [this.mesh, this.mirror]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
    }
  }

  update(t: number, ambientTime: number, level: number): void {
    for (const m of this.mats) {
      m.uniforms.uT.value = t;
      m.uniforms.uAmb.value = ambientTime;
      m.uniforms.uLevel.value = level;
    }
  }

  dispose(): void {
    this.geo.dispose();
    for (const m of this.mats) m.dispose();
  }
}

function moteMaterial(mirror: boolean): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    defines: mirror ? { MIRROR: 1 } : {},
    uniforms: { uT: { value: 0 }, uAmb: { value: 0 }, uLevel: { value: 1 } },
    vertexShader: /* glsl */ `
      #define FLIGHT ${MOTE_FLIGHT.toFixed(1)}
      uniform float uT;
      uniform float uAmb;
      uniform float uLevel;
      attribute vec3 iFrom;
      attribute vec3 iVia;
      attribute vec3 iTo;
      attribute float iDepart;
      attribute vec3 iColor;
      attribute float iSeed;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float s = (uT - iDepart) / FLIGHT;
        if (s < 0.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vColor = vec3(0.0);
          vUv = uv;
          return;
        }
        float v = 1.0 - clamp(s, 0.0, 1.0);
        float u = 1.0 - v * v * v;
        vec3 p = (1.0 - u) * (1.0 - u) * iFrom + 2.0 * u * (1.0 - u) * iVia + u * u * iTo;
        // 灯籠の灯 (暖色・大きい) から星 (白・小さい) へ
        vec3 star = vec3(0.85, 0.88, 1.0);
        float twinkle = 0.75 + 0.25 * sin(uAmb * (0.7 + iSeed) + iSeed * 40.0) * smoothstep(0.8, 1.0, u);
        vColor = mix(iColor * 1.8, star * 1.4, smoothstep(0.3, 1.0, u)) * twinkle * uLevel;
        vColor *= smoothstep(0.0, 0.03, s);
        float size = mix(0.28, 0.55, smoothstep(0.6, 1.0, u));
        #ifdef MIRROR
          p.y = -p.y;
          vColor *= 0.2;
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * vec2(size, size ${mirror ? '* 1.7' : ''});
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      ${GLOW_PROFILE}
      void main() {
        gl_FragColor = vec4(vColor * glowProfile(vUv), 1.0);
      }`,
  });
}
