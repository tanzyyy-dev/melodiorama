import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type MeshStandardMaterial,
} from 'three';
import { ballPosition, ballScale, type BallFlight } from '../choreography';
import type { Vec3 } from '../layout';

const POOL = 28;
const TRAIL_POINTS = 14;
const TRAIL_DT = 0.012;
/** 1 個の鉄球が見えている最長時間 (放出から排出まで) */
const MAX_LIFE = 2.0;

/** 落ちていく鉄球の後ろに残る、ごく淡い光の筋 (カメラに向いた帯) */
class Trail {
  readonly mesh: Mesh;
  private readonly positions = new Float32Array(TRAIL_POINTS * 6);
  private readonly alphas = new Float32Array(TRAIL_POINTS * 2);
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;

  constructor() {
    const index: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aAlpha', new BufferAttribute(this.alphas, 1));
    this.material = new ShaderMaterial({
      uniforms: { uColor: { value: new Color(0xcfe3ff).multiplyScalar(1.2) } },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() { gl_FragColor = vec4(uColor * vAlpha, 1.0); }`,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  update(samples: Vec3[], valid: boolean[], camPos: Vector3, width: number, strength: number): void {
    const p = this.positions;
    const tangent = new Vector3();
    const toCam = new Vector3();
    const side = new Vector3();
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const cur = samples[i];
      const next = samples[Math.min(TRAIL_POINTS - 1, i + 1)];
      const prev = samples[Math.max(0, i - 1)];
      tangent.set(next.x - prev.x, next.y - prev.y, next.z - prev.z);
      toCam.set(camPos.x - cur.x, camPos.y - cur.y, camPos.z - cur.z);
      side.crossVectors(tangent, toCam);
      const len = side.length();
      const u = i / (TRAIL_POINTS - 1);
      side.multiplyScalar(len > 1e-6 ? (width * (1 - u)) / len : 0);
      p.set([cur.x + side.x, cur.y + side.y, cur.z + side.z, cur.x - side.x, cur.y - side.y, cur.z - side.z], i * 6);
      const a = valid[i] ? Math.pow(1 - u, 1.8) * strength : 0;
      this.alphas[i * 2] = a;
      this.alphas[i * 2 + 1] = a;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * 1 音に 1 個の鉄球。管から落ち、バーを打ち、ガラスで跳ね返って樋に消える。
 * 同時に見える数は限られるので、メッシュは使い回す。
 */
export class Balls {
  readonly group = new Group();
  private readonly geo = new SphereGeometry(1, 24, 16);
  private readonly meshes: Mesh[] = [];
  private readonly trails: Trail[] = [];
  private readonly releases: number[];
  private readonly tmp: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly samples: Vec3[] = Array.from({ length: TRAIL_POINTS }, () => ({ x: 0, y: 0, z: 0 }));
  private readonly valid: boolean[] = new Array(TRAIL_POINTS).fill(false);

  constructor(
    private readonly flights: BallFlight[],
    steel: MeshStandardMaterial,
  ) {
    this.releases = flights.map((f) => f.release);
    for (let i = 0; i < POOL; i++) {
      const mesh = new Mesh(this.geo, steel);
      mesh.castShadow = true;
      mesh.visible = false;
      this.meshes.push(mesh);
      this.group.add(mesh);
      const trail = new Trail();
      trail.mesh.visible = false;
      this.trails.push(trail);
      this.group.add(trail.mesh);
    }
  }

  update(t: number, camPos: Vector3, trailStrength: number): void {
    // 放出時刻が t 以前で、まだ消えていないものを探す
    let hi = this.releases.length - 1;
    let lo = 0;
    let last = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.releases[mid] <= t) {
        last = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    let used = 0;
    for (let i = last; i >= 0 && used < POOL; i--) {
      const f = this.flights[i];
      if (f.release < t - MAX_LIFE) break;
      if (t > f.end || !ballPosition(f, t, this.tmp)) continue;
      const mesh = this.meshes[used];
      mesh.visible = true;
      mesh.position.set(this.tmp.x, this.tmp.y, this.tmp.z);
      mesh.scale.setScalar(f.radius * Math.max(0.001, ballScale(f, t)));
      // 尾: 過去の時刻の位置を同じ関数で求める
      for (let k = 0; k < TRAIL_POINTS; k++) {
        const tt = t - k * TRAIL_DT;
        const ok = tt >= f.release && ballPosition(f, tt, this.samples[k]);
        this.valid[k] = ok;
        if (!ok) Object.assign(this.samples[k], this.samples[Math.max(0, k - 1)]);
      }
      const trail = this.trails[used];
      trail.mesh.visible = trailStrength > 0;
      trail.update(this.samples, this.valid, camPos, f.radius * 0.7, trailStrength);
      used++;
    }
    for (let i = used; i < POOL; i++) {
      this.meshes[i].visible = false;
      this.trails[i].mesh.visible = false;
    }
  }

  dispose(): void {
    this.geo.dispose();
    for (const tr of this.trails) tr.dispose();
  }
}
