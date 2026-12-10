import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { LOWEST_MIDI, STRING_COUNT, boardY, isWound, stringLength, stringRadius, stringX } from '../harp';
import type { StringLook } from '../vibration';

const SEGMENTS = 32;

/** 弦の色: 半音階ハープの習わしにならい、幹音は生成りのナイロン (C は赤、F は紺)、派生音は黒。低音の巻線は銅色と黒鉄色 */
export function stringColor(midi: number): Color {
  const pc = midi % 12;
  const sharp = [1, 3, 6, 8, 10].includes(pc);
  if (isWound(midi)) return new Color(sharp ? 0x2b2a2c : pc === 0 ? 0xb0553a : 0xb98a5a);
  if (sharp) return new Color(0x1d1a1c);
  if (pc === 0) return new Color(0xb3262b);
  if (pc === 5) return new Color(0x1f2d63);
  return new Color(0xe9dcc2);
}

/**
 * 68 本の弦。1 本ずつの細い帯をカメラに向けて描き、シェーダーで
 *  ・ピックに押された「く」の字の曲がり
 *  ・振動の帯 (振動する弦は両端で止まる時間が長いので、帯の縁ほど濃く見える)
 *  ・円柱としての陰影と、照明の映り込み
 * をつける。細い弦が画面で 1 画素より細くならないよう、そのぶん薄く描く (チラつき防止)。
 * 光は照明 (uKeyDir) と部屋の明かりからだけ受け、弦自身は光らない。
 */
export class Strings {
  readonly mesh: Mesh;
  private readonly geo = new InstancedBufferGeometry();
  private readonly mat: ShaderMaterial;
  private readonly amp: InstancedBufferAttribute;
  private readonly defl: InstancedBufferAttribute;

  constructor() {
    const n = SEGMENTS + 1;
    const pos = new Float32Array(n * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      pos.set([-1, i / SEGMENTS, 0, 1, i / SEGMENTS, 0], i * 6);
      if (i > 0) idx.push((i - 1) * 2, (i - 1) * 2 + 1, i * 2, i * 2, (i - 1) * 2 + 1, i * 2 + 1);
    }
    this.geo.setAttribute('position', new BufferAttribute(pos, 3));
    this.geo.setIndex(idx);
    const base = new Float32Array(STRING_COUNT * 3);
    const len = new Float32Array(STRING_COUNT);
    const rad = new Float32Array(STRING_COUNT);
    const col = new Float32Array(STRING_COUNT * 3);
    const metal = new Float32Array(STRING_COUNT);
    for (let i = 0; i < STRING_COUNT; i++) {
      const m = i + LOWEST_MIDI;
      const x = stringX(m);
      base.set([x, boardY(x), 0], i * 3);
      len[i] = stringLength(m);
      rad[i] = stringRadius(m);
      const c = stringColor(m);
      col.set([c.r, c.g, c.b], i * 3);
      metal[i] = isWound(m) ? 1 : 0;
    }
    this.geo.setAttribute('aBase', new InstancedBufferAttribute(base, 3));
    this.geo.setAttribute('aLen', new InstancedBufferAttribute(len, 1));
    this.geo.setAttribute('aRadius', new InstancedBufferAttribute(rad, 1));
    this.geo.setAttribute('aColor', new InstancedBufferAttribute(col, 3));
    this.geo.setAttribute('aMetal', new InstancedBufferAttribute(metal, 1));
    this.amp = new InstancedBufferAttribute(new Float32Array(STRING_COUNT), 1);
    this.amp.setUsage(DynamicDrawUsage);
    this.defl = new InstancedBufferAttribute(new Float32Array(STRING_COUNT * 2), 2);
    this.defl.setUsage(DynamicDrawUsage);
    this.geo.setAttribute('aAmp', this.amp);
    this.geo.setAttribute('aDefl', this.defl);
    this.geo.instanceCount = STRING_COUNT;

    this.mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPixel: { value: 0.001 },
        uKeyDir: { value: new Vector3(0.4, 0.8, 0.5).normalize() },
        uKeyColor: { value: new Color(1.0, 0.86, 0.68) },
        uFillDir: { value: new Vector3(-0.6, 0.3, -0.5).normalize() },
        uFillColor: { value: new Color(0.35, 0.42, 0.55) },
        uAmbient: { value: new Color(0.22, 0.18, 0.15) },
        uLevel: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aBase;
        attribute float aLen;
        attribute float aRadius;
        attribute vec3 aColor;
        attribute float aMetal;
        attribute float aAmp;
        attribute vec2 aDefl;
        uniform float uPixel;
        varying vec3 vColor;
        varying float vMetal;
        varying float vAcross;
        varying float vCore;
        varying float vBlur;
        varying float vCover;
        varying vec3 vSide;
        varying vec3 vToCam;
        void main() {
          float s = position.y;
          vec3 p = aBase + vec3(0.0, s * aLen, 0.0);
          float beta = clamp(aDefl.y, 0.01, 0.99);
          float tri = s < beta ? s / beta : (1.0 - s) / (1.0 - beta);
          p.x += aDefl.x * tri;
          vec3 toCam = normalize(cameraPosition - p);
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
          float px = uPixel * length(cameraPosition - p);
          float core = max(aRadius, 0.55 * px);
          float blur = aAmp * sin(3.14159265 * s) * abs(side.x);
          float halfW = core + blur;
          p += side * position.x * halfW;
          vAcross = position.x * halfW;
          vCore = core;
          vBlur = blur;
          vCover = aRadius / core;
          vColor = aColor;
          vMetal = aMetal;
          vSide = side;
          vToCam = toCam;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uKeyDir;
        uniform vec3 uKeyColor;
        uniform vec3 uFillDir;
        uniform vec3 uFillColor;
        uniform vec3 uAmbient;
        uniform float uLevel;
        varying vec3 vColor;
        varying float vMetal;
        varying float vAcross;
        varying float vCore;
        varying float vBlur;
        varying float vCover;
        varying vec3 vSide;
        varying vec3 vToCam;
        void main() {
          float a = abs(vAcross);
          // 振動の帯: 正弦振動する弦の居場所の分布 1/(π√(A² − x²)) を、弦の太さの幅でならす
          float alpha;
          vec3 n;
          if (vBlur > 1e-6) {
            float span = vBlur + vCore;
            float d = clamp(a / span, 0.0, 0.985);
            alpha = vCover * (vCore / span) / sqrt(1.0 - d * d);
            n = normalize(vToCam + vSide * sign(vAcross) * 0.35);
          } else {
            float u = clamp(a / vCore, 0.0, 1.0);
            alpha = vCover * (1.0 - smoothstep(0.75, 1.0, u));
            n = normalize(vSide * sign(vAcross) * u + vToCam * sqrt(max(0.0, 1.0 - u * u)));
          }
          float diff = max(dot(n, uKeyDir), 0.0);
          float fill = max(dot(n, uFillDir), 0.0);
          vec3 h = normalize(uKeyDir + vToCam);
          float spec = pow(max(dot(n, h), 0.0), mix(18.0, 40.0, vMetal)) * mix(0.35, 0.9, vMetal);
          vec3 c = vColor * (uAmbient + uKeyColor * diff * 0.9 + uFillColor * fill) + uKeyColor * spec;
          gl_FragColor = vec4(c * uLevel, clamp(alpha, 0.0, 1.0));
        }`,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** 照明の向きと明るさ (シーンの照明に合わせる) */
  setLighting(keyDir: Vector3, level: number): void {
    this.mat.uniforms.uKeyDir.value.copy(keyDir).normalize();
    this.mat.uniforms.uLevel.value = level;
  }

  update(look: StringLook, pixelScale: number): void {
    this.mat.uniforms.uPixel.value = pixelScale;
    const a = this.amp.array as Float32Array;
    const d = this.defl.array as Float32Array;
    for (let i = 0; i < STRING_COUNT; i++) {
      a[i] = look.amp[i];
      d[i * 2] = look.defl[i];
      d[i * 2 + 1] = look.beta[i];
    }
    this.amp.needsUpdate = true;
    this.defl.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
