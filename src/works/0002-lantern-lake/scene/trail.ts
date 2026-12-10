import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector3,
  type Camera,
} from 'three';
import type { Choreography } from '../choreography';

/** 軌跡が残る時間 (秒) */
export const TRAIL_SECONDS = 2.6;
const SAMPLES = 160;

/**
 * 光の精の軌跡。過去 TRAIL_SECONDS 秒の位置を同じ関数 (choreo.spirit) で求めて帯にする。
 * 前フレームの状態を持たないので、一時停止・再開・途中からの再生でも同じ形になる。
 * 旋律が鈴から鈴へ移るので、軌跡はそのまま旋律線 (音の高さの動き) を描く。
 */
export class Trail {
  readonly mesh: Mesh;
  readonly mirror: Mesh;
  private readonly geo = new BufferGeometry();
  private readonly pos = new Float32Array(SAMPLES * 2 * 3);
  private readonly fade = new Float32Array(SAMPLES * 2);
  private readonly pts = Array.from({ length: SAMPLES }, () => new Vector3());
  private readonly tangent = new Vector3();
  private readonly view = new Vector3();
  private readonly side = new Vector3();

  constructor(private readonly choreo: Choreography) {
    const sideAttr = new Float32Array(SAMPLES * 2);
    const index: number[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      sideAttr[i * 2] = -1;
      sideAttr[i * 2 + 1] = 1;
      if (i < SAMPLES - 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.geo.setIndex(index);
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('aFade', new BufferAttribute(this.fade, 1).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('aSide', new BufferAttribute(sideAttr, 1));
    this.mesh = new Mesh(this.geo, trailMaterial(false));
    this.mirror = new Mesh(this.geo, trailMaterial(true));
    for (const m of [this.mesh, this.mirror]) {
      m.frustumCulled = false;
      m.renderOrder = 6;
    }
  }

  update(t: number, camera: Camera): void {
    const { choreo, pts } = this;
    const dt = TRAIL_SECONDS / (SAMPLES - 1);
    for (let i = 0; i < SAMPLES; i++) choreo.spirit(t - i * dt, pts[i]);
    for (let i = 0; i < SAMPLES; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(SAMPLES - 1, i + 1)];
      this.tangent.subVectors(a, b);
      this.view.subVectors(camera.position, pts[i]);
      this.side.crossVectors(this.tangent, this.view);
      const len = this.side.length();
      const age = i / (SAMPLES - 1);
      const presence = choreo.spiritPresence(t - i * dt);
      const width = 0.045 * Math.pow(1 - age, 0.6) + 0.004;
      if (len > 1e-6) this.side.multiplyScalar(width / len);
      else this.side.set(0, 0, 0);
      const p = pts[i];
      this.pos.set([p.x - this.side.x, p.y - this.side.y, p.z - this.side.z], i * 6);
      this.pos.set([p.x + this.side.x, p.y + this.side.y, p.z + this.side.z], i * 6 + 3);
      const f = Math.pow(1 - age, 1.8) * presence;
      this.fade[i * 2] = f;
      this.fade[i * 2 + 1] = f;
    }
    this.geo.getAttribute('position').needsUpdate = true;
    this.geo.getAttribute('aFade').needsUpdate = true;
    const visible = choreo.spiritPresence(t) > 0 || choreo.spiritPresence(t - TRAIL_SECONDS) > 0;
    this.mesh.visible = visible;
    this.mirror.visible = visible;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
    (this.mirror.material as ShaderMaterial).dispose();
  }
}

function trailMaterial(mirror: boolean): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    defines: mirror ? { MIRROR: 1 } : {},
    vertexShader: /* glsl */ `
      attribute float aFade;
      attribute float aSide;
      varying float vFade;
      varying float vSide;
      void main() {
        vec3 p = position;
        vFade = aFade;
        #ifdef MIRROR
          p.y = -p.y;
          vFade *= 0.2;
        #endif
        vSide = aSide;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vFade;
      varying float vSide;
      void main() {
        float a = vFade * (1.0 - vSide * vSide);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * a * 1.6, 1.0);
      }`,
  });
}
