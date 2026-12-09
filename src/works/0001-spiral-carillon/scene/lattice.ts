import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector2 } from 'three';
import type { LatticeSegment } from '../choreography';
import { glowColor } from './materials';

/**
 * 和声の軌跡: 各小節で続けて鳴った音のバーどうしを光の糸で結ぶ。
 * 糸は音に合わせて伸び、明るく光ってから淡く残る。曲の終わりには
 * 楽曲全体の和声が塔の中に張られた一枚の模様として浮かび上がる。
 *
 * 線の太さを端末によらず一定のピクセル幅にするため、頂点シェーダで
 * スクリーン空間に広げた帯として描く。
 */
export class Lattice {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly geometry: BufferGeometry;

  constructor(segments: LatticeSegment[]) {
    const n = segments.length;
    const aA = new Float32Array(n * 4 * 3);
    const aB = new Float32Array(n * 4 * 3);
    const aSide = new Float32Array(n * 4);
    const aWhich = new Float32Array(n * 4);
    const aTime = new Float32Array(n * 4);
    const aColorA = new Float32Array(n * 4 * 3);
    const aColorB = new Float32Array(n * 4 * 3);
    const position = new Float32Array(n * 4 * 3);
    const index: number[] = [];
    segments.forEach((s, i) => {
      const ca = glowColor(s.midiA);
      const cb = glowColor(s.midiB);
      for (let k = 0; k < 4; k++) {
        const v = i * 4 + k;
        aA.set([s.a.x, s.a.y, s.a.z], v * 3);
        aB.set([s.b.x, s.b.y, s.b.z], v * 3);
        position.set([(s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2, (s.a.z + s.b.z) / 2], v * 3);
        aSide[v] = k % 2 === 0 ? -1 : 1;
        aWhich[v] = k < 2 ? 0 : 1;
        aTime[v] = s.time;
        aColorA.set([ca.r, ca.g, ca.b], v * 3);
        aColorB.set([cb.r, cb.g, cb.b], v * 3);
      }
      const b = i * 4;
      index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('aA', new BufferAttribute(aA, 3));
    g.setAttribute('aB', new BufferAttribute(aB, 3));
    g.setAttribute('aSide', new BufferAttribute(aSide, 1));
    g.setAttribute('aWhich', new BufferAttribute(aWhich, 1));
    g.setAttribute('aTime', new BufferAttribute(aTime, 1));
    g.setAttribute('aColorA', new BufferAttribute(aColorA, 3));
    g.setAttribute('aColorB', new BufferAttribute(aColorB, 3));
    g.setIndex(index);
    this.geometry = g;

    this.material = new ShaderMaterial({
      uniforms: {
        uTime: { value: -100 },
        uFloor: { value: 0.08 },
        uFlash: { value: 1 },
        uWidth: { value: 2 },
        uResolution: { value: new Vector2(1, 1) },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uFloor;
        uniform float uFlash;
        uniform float uWidth;
        uniform vec2 uResolution;
        attribute vec3 aA;
        attribute vec3 aB;
        attribute float aSide;
        attribute float aWhich;
        attribute float aTime;
        attribute vec3 aColorA;
        attribute vec3 aColorB;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSide;
        void main() {
          float age = uTime - aTime;
          // 打ったバーから次のバーへ、糸が伸びていく
          float grow = clamp((age + 0.2) / 0.2, 0.0, 1.0);
          vec4 ca = projectionMatrix * modelViewMatrix * vec4(aA, 1.0);
          vec4 cb = projectionMatrix * modelViewMatrix * vec4(mix(aA, aB, grow), 1.0);
          vec2 sa = ca.xy / ca.w;
          vec2 sb = cb.xy / cb.w;
          vec2 d = (sb - sa) * uResolution;
          vec2 dir = length(d) > 0.0001 ? normalize(d) : vec2(1.0, 0.0);
          vec2 nrm = vec2(-dir.y, dir.x);
          vec4 c = mix(ca, cb, aWhich);
          c.xy += nrm * aSide * uWidth / uResolution * c.w;
          gl_Position = c;
          float flash = exp(-max(age, 0.0) / 0.8) * uFlash;
          vAlpha = age < -0.2 ? 0.0 : uFloor + (1.0 - uFloor) * flash;
          vColor = mix(aColorA, aColorB, aWhich);
          vSide = aSide;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSide;
        void main() {
          float edge = 1.0 - vSide * vSide;
          gl_FragColor = vec4(vColor * vAlpha * edge * 1.4, 1.0);
        }`,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
  }

  update(t: number, floor: number, flash: number, widthPx: number, width: number, height: number): void {
    const u = this.material.uniforms;
    u.uTime.value = t;
    u.uFloor.value = floor;
    u.uFlash.value = flash;
    u.uWidth.value = widthPx;
    (u.uResolution.value as Vector2).set(width, height);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
