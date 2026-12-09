import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { currentStint, marblePosition, type MarbleKind, type MarblePath } from '../choreography';
import type { Vec3 } from '../layout';

interface MarbleView {
  path: MarblePath;
  mesh: Mesh;
  core: Mesh | null;
  trail: Trail;
  /** 各区間の開始時点までの累積飛行時間 (回転の計算用) */
  flightBefore: number[];
}

const TRAIL_POINTS = 22;
const TRAIL_DT = 0.013;

const TRAIL_COLORS: Record<MarbleKind, number> = {
  gold: 0xffc46b,
  bronzeA: 0xff8a50,
  bronzeB: 0xffa070,
  glassA: 0x8fd0ff,
  glassB: 0xb9a8ff,
};

/** ビー玉の通り道に残る細い光の尾 (カメラに向いた帯) */
class Trail {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly alphas: Float32Array;
  private readonly geometry: BufferGeometry;

  constructor(color: number, private readonly width: number) {
    this.geometry = new BufferGeometry();
    this.positions = new Float32Array(TRAIL_POINTS * 2 * 3);
    this.alphas = new Float32Array(TRAIL_POINTS * 2);
    const index: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aAlpha', new BufferAttribute(this.alphas, 1));
    const material = new ShaderMaterial({
      uniforms: { uColor: { value: new Color(color).multiplyScalar(1.6) } },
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
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  update(samples: Vec3[], valid: boolean[], camPos: Vector3, strength: number): void {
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
      const w = len > 1e-6 ? (this.width * (1 - u)) / len : 0;
      side.multiplyScalar(w);
      const k = i * 6;
      p[k] = cur.x + side.x;
      p[k + 1] = cur.y + side.y;
      p[k + 2] = cur.z + side.z;
      p[k + 3] = cur.x - side.x;
      p[k + 4] = cur.y - side.y;
      p[k + 5] = cur.z - side.z;
      const a = valid[i] ? Math.pow(1 - u, 1.6) * strength : 0;
      this.alphas[i * 2] = a;
      this.alphas[i * 2 + 1] = a;
    }
    (this.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aAlpha') as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as Material).dispose();
  }
}

function createMarbleMaterial(kind: MarbleKind): Material {
  switch (kind) {
    case 'gold':
      return new MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.14, emissive: 0xff9c2e, emissiveIntensity: 0.35 });
    case 'bronzeA':
    case 'bronzeB':
      return new MeshStandardMaterial({ color: 0xc27448, metalness: 1, roughness: 0.24, emissive: 0x6a2a10, emissiveIntensity: 0.3 });
    default:
      return new MeshPhysicalMaterial({
        color: kind === 'glassA' ? 0xcbeaff : 0xe0d6ff,
        metalness: 0,
        roughness: 0.03,
        clearcoat: 1,
        transparent: true,
        opacity: 0.5,
        emissive: kind === 'glassA' ? 0x3b8fe0 : 0x7a5ee0,
        emissiveIntensity: 0.55,
      });
  }
}

/** 演奏するビー玉たち。位置は振り付けから音楽時刻 t だけで決まる */
export class Marbles {
  readonly group = new Group();
  private readonly views: MarbleView[] = [];
  private readonly sphere = new SphereGeometry(1, 32, 20);
  private readonly coreGeo = new SphereGeometry(1, 16, 10);
  private readonly materials: Material[] = [];
  private readonly samples: Vec3[] = Array.from({ length: TRAIL_POINTS }, () => ({ x: 0, y: 0, z: 0 }));
  private readonly valid: boolean[] = new Array(TRAIL_POINTS).fill(false);
  private readonly tmp: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(paths: MarblePath[]) {
    for (const path of paths) {
      const mat = createMarbleMaterial(path.kind);
      this.materials.push(mat);
      const mesh = new Mesh(this.sphere, mat);
      mesh.castShadow = true;
      mesh.visible = false;
      let core: Mesh | null = null;
      if (path.kind.startsWith('glass')) {
        // ガラス玉の中のねじれ模様 (回転が見えるように)
        const coreMat = new MeshStandardMaterial({
          color: path.kind === 'glassA' ? 0x4fb3ff : 0xb07cff,
          emissive: path.kind === 'glassA' ? 0x2a7fe0 : 0x7a3fe0,
          emissiveIntensity: 1.2,
          roughness: 0.4,
        });
        this.materials.push(coreMat);
        core = new Mesh(this.coreGeo, coreMat);
        core.scale.set(0.62, 0.18, 0.62);
        mesh.add(core);
      }
      this.group.add(mesh);
      const trail = new Trail(TRAIL_COLORS[path.kind], path.radius * 0.75);
      this.group.add(trail.mesh);
      const flightBefore: number[] = [];
      let acc = 0;
      for (const s of path.segments) {
        flightBefore.push(acc);
        if (!s.rest && Number.isFinite(s.t1)) acc += s.t1 - s.t0;
      }
      this.views.push({ path, mesh, core, trail, flightBefore });
    }
  }

  update(t: number, camPos: Vector3, trailStrength: number): void {
    for (const v of this.views) {
      const stint = currentStint(v.path, t);
      const visible = stint !== null && marblePosition(v.path, t, this.tmp);
      v.mesh.visible = visible;
      if (!visible || !stint) {
        v.trail.mesh.visible = false;
        continue;
      }
      // ランタンから出るときに膨らみ、受け皿に落ちて小さくなる
      const grow = Math.min(1, (t - stint.appear) / 0.25);
      const shrink = Number.isFinite(stint.vanish) ? Math.min(1, (stint.vanish - t) / 0.2) : 1;
      const s = v.path.radius * Math.max(0.001, Math.min(grow, shrink));
      v.mesh.scale.setScalar(s);
      v.mesh.position.set(this.tmp.x, this.tmp.y, this.tmp.z);

      // 回転: 飛んでいる間だけ転がる
      const segIdx = this.segmentIndex(v.path, t);
      const seg = v.path.segments[segIdx];
      const flight = v.flightBefore[segIdx] + (seg.rest ? 0 : t - seg.t0);
      v.mesh.rotation.set(flight * 7.3, flight * 3.1, flight * 1.7);

      // 尾: 過去の位置を同じ関数で求める (状態を持たない)
      for (let i = 0; i < TRAIL_POINTS; i++) {
        const tt = t - i * TRAIL_DT;
        const ok = tt >= stint.appear && marblePosition(v.path, tt, this.samples[i]);
        this.valid[i] = ok;
        if (!ok) {
          const prev = this.samples[Math.max(0, i - 1)];
          this.samples[i].x = prev.x;
          this.samples[i].y = prev.y;
          this.samples[i].z = prev.z;
        }
      }
      v.trail.mesh.visible = trailStrength > 0;
      v.trail.update(this.samples, this.valid, camPos, trailStrength);
    }
  }

  private segmentIndex(path: MarblePath, t: number): number {
    const segs = path.segments;
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].t0 <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  dispose(): void {
    this.sphere.dispose();
    this.coreGeo.dispose();
    for (const m of this.materials) m.dispose();
    for (const v of this.views) v.trail.dispose();
  }
}

