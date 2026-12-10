import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Vector3,
} from 'three';

/**
 * 光の粒 (雫・灯籠の灯・鈴の輝き・光の精) を、カメラに正対する四角形として描く。
 * 1 回の描画で全部を描き、同じジオメトリを上下反転して湖面への映り込みも描く。
 *
 * 点スプライト (gl_PointSize) は端末ごとに最大サイズが違うため使わない。
 */
export class GlowLayer {
  readonly mesh: Mesh;
  readonly mirror: Mesh;
  private readonly geo: InstancedBufferGeometry;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private count = 0;

  constructor(readonly capacity: number) {
    const quad = new PlaneGeometry(1, 1);
    this.geo = new InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    const attr = (a: Float32Array, n: number) => new InstancedBufferAttribute(a, n).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('iPos', attr(this.pos, 3));
    this.geo.setAttribute('iColor', attr(this.col, 3));
    this.geo.setAttribute('iSize', attr(this.size, 1));
    this.geo.instanceCount = 0;

    this.mesh = new Mesh(this.geo, glowMaterial(false));
    this.mirror = new Mesh(this.geo, glowMaterial(true));
    for (const m of [this.mesh, this.mirror]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
    }
  }

  begin(): void {
    this.count = 0;
  }

  /** 光の粒を 1 つ追加する。color は HDR (1 を超えてよい) */
  add(p: Vector3, r: number, g: number, b: number, size: number): void {
    if (this.count >= this.capacity || size <= 0 || r + g + b <= 1e-4) return;
    const i = this.count++;
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.col[i * 3] = r;
    this.col[i * 3 + 1] = g;
    this.col[i * 3 + 2] = b;
    this.size[i] = size;
  }

  end(): void {
    this.geo.instanceCount = this.count;
    for (const name of ['iPos', 'iColor', 'iSize']) {
      const a = this.geo.getAttribute(name) as InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
    (this.mirror.material as ShaderMaterial).dispose();
  }
}

/** 光の粒の形: 明るい芯と、なだらかな暈 (かさ) */
export const GLOW_PROFILE = /* glsl */ `
  float glowProfile(vec2 uv) {
    vec2 d = uv * 2.0 - 1.0;
    float r2 = dot(d, d);
    float core = exp(-r2 * 22.0);
    float halo = exp(-r2 * 4.0) * 0.32;
    return (core + halo) * smoothstep(1.0, 0.6, sqrt(r2));
  }
`;

function glowMaterial(mirror: boolean): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    defines: mirror ? { MIRROR: 1 } : {},
    vertexShader: /* glsl */ `
      attribute vec3 iPos;
      attribute vec3 iColor;
      attribute float iSize;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vec3 p = iPos;
        vec2 scale = vec2(iSize);
        vColor = iColor;
        #ifdef MIRROR
          // 湖面 (y = 0) に映った像: 上下反転し、縦に少し伸ばして暗くする
          p.y = -p.y;
          scale.y *= 1.7;
          vColor *= 0.22;
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * scale;
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      ${GLOW_PROFILE}
      void main() {
        float a = glowProfile(vUv);
        gl_FragColor = vec4(vColor * a, 1.0);
      }`,
  });
}
