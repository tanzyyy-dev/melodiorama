import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

/**
 * 映り込み用の環境マップ: 夕方の工房 (暖色の壁、高窓の明かり、作業灯)。外部画像は使わない (0005 と同じ作り)
 */
export function createWorkshopEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const scene = new Scene();
  const domeGeo = new SphereGeometry(10, 32, 16);
  const domeMat = new ShaderMaterial({
    side: BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 ceiling = vec3(0.10, 0.08, 0.07);
        vec3 wall = vec3(0.30, 0.20, 0.13);
        vec3 floorC = vec3(0.09, 0.06, 0.04);
        vec3 c = h > 0.0 ? mix(wall, ceiling, smoothstep(0.1, 0.8, h)) : mix(wall, floorC, smoothstep(0.0, -0.3, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new Mesh(domeGeo, domeMat));
  const lampGeo = new BoxGeometry(1, 1, 1);
  const mats: MeshBasicMaterial[] = [];
  // 高窓 (横長) と作業灯
  for (const [x, y, z, sx, sy, power] of [
    [5, 5, -4, 4, 1.2, 1.6],
    [-6, 4, 2, 1.0, 1.0, 1.1],
    [0, 8, 3, 1.5, 0.3, 0.9],
  ] as const) {
    const m = new MeshBasicMaterial({ color: 0xffe2b8 });
    m.color.multiplyScalar(power);
    mats.push(m);
    const lamp = new Mesh(lampGeo, m);
    lamp.position.set(x, y, z);
    lamp.scale.set(sx, sy, sx);
    lamp.lookAt(0, 0, 0);
    scene.add(lamp);
  }
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  domeGeo.dispose();
  domeMat.dispose();
  lampGeo.dispose();
  for (const m of mats) m.dispose();
  return target;
}

/** 工房の床 (板張りの暗い床) と、遠くの壁の暗がり */
export class Room {
  readonly floor: Mesh;
  readonly backdrop: Mesh;
  private readonly floorGeo = new CircleGeometry(14, 64);
  private readonly floorMat = new MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.8, metalness: 0 });
  private readonly domeGeo = new SphereGeometry(30, 32, 16);
  private readonly domeMat: ShaderMaterial;

  constructor() {
    this.floor = new Mesh(this.floorGeo, this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.domeMat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { uLevel: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 low = vec3(0.035, 0.024, 0.018);
          vec3 mid = vec3(0.085, 0.058, 0.040);
          vec3 high = vec3(0.020, 0.016, 0.016);
          vec3 c = h < 0.15 ? mix(low, mid, smoothstep(-0.1, 0.15, h)) : mix(mid, high, smoothstep(0.15, 0.7, h));
          gl_FragColor = vec4(c * (0.5 + 0.5 * uLevel), 1.0);
        }`,
    });
    this.backdrop = new Mesh(this.domeGeo, this.domeMat);
    this.backdrop.renderOrder = -10;
  }

  update(level: number): void {
    this.domeMat.uniforms.uLevel.value = level;
  }

  dispose(): void {
    this.floorGeo.dispose();
    this.floorMat.dispose();
    this.domeGeo.dispose();
    this.domeMat.dispose();
  }
}
