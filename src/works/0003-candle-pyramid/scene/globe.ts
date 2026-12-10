import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CustomBlending,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Points,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Curve,
  Vector2,
  Vector3,
  type Camera,
  type Material,
  type Side,
} from 'three';
import {
  BASE_TOP,
  CANDLE_COUNT,
  COLLAR_TOP,
  GLOBE_RI,
  GLOBE_RM,
  GLOBE_RO,
  GLOBE_Y,
  JET_ANGLES,
  JET_TUBE_R,
  SNOW_E_BOTTOM,
  SNOW_E_TOP,
  VENT_R,
  globeRadiusAt,
} from '../layout';
import type { Snow, FlakePosition } from '../snow';
import type { Materials } from './pyramid';

/**
 * ガラス: 色 (拡散反射) を持たず、映り込み (環境とろうそくの光の鏡面反射) だけを足し、
 * 後ろをわずかに暗くする。映り込みは加算 (前乗算アルファ) で重ねる。
 */
function glassMaterial(side: Side): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color: 0x000000,
    metalness: 0,
    roughness: 0.04,
    ior: 1.5,
    specularIntensity: 1,
    transparent: true,
    depthWrite: false,
    side,
  });
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  m.userData.fade = { value: 1 };
  m.userData.light = { value: 1 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFade = m.userData.fade;
    shader.uniforms.uLight = m.userData.light;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uFade;\nuniform float uLight;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `{
          float facing = abs(dot(normalize(vViewPosition), normal));
          float a = 0.035 + 0.25 * pow(1.0 - facing, 3.0);
          // 点光源は炎の位置そのものではない (2 本ずつの代表) うえ、粗さの小さいガラスでは
          // 光源の像が強い光点になるため、直接光の鏡面反射は使わない
          // 縁で強まる、ろうそくに照らされた部屋の映り込み (フレネル)。
          // 環境マップの映り込みは、部屋の灯りの箱がガラスに染みのように映るため使わない
          vec3 refl = vec3(0.32, 0.2, 0.13) * pow(1.0 - facing, 3.0) * 0.45 * uLight;
          gl_FragColor = vec4(refl * uFade, a * uFade);
        }`,
      );
  };
  return m;
}

/** 球面上の経線に沿った曲線 (揚げ管の通り道) */
class Meridian extends Curve<Vector3> {
  constructor(
    private readonly phi: number,
    private readonly e0: number,
    private readonly e1: number,
  ) {
    super();
  }
  override getPoint(u: number, out = new Vector3()): Vector3 {
    const e = this.e0 + (this.e1 - this.e0) * u;
    const h = GLOBE_RM * Math.cos(e);
    return out.set(Math.cos(this.phi) * h, GLOBE_Y + GLOBE_RM * Math.sin(e), Math.sin(this.phi) * h);
  }
}

/**
 * スノードーム: 二重のガラス球、ガラスを受ける真鍮の輪、頂上の煙突、空気の取り入れ口、
 * 雪片を吹き上げる 4 本の揚げ管、そして雪片。
 */
export class Globe {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly ownMats: Material[] = [];
  private readonly glass: MeshPhysicalMaterial[] = [];
  private readonly flakeMat: ShaderMaterial;
  private readonly flakePos: Float32Array;
  private readonly flakeGeo: BufferGeometry;
  private readonly p: FlakePosition = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly snow: Snow,
    mats: Materials,
  ) {
    const g = <T extends BufferGeometry>(x: T) => (this.geos.push(x), x);

    // ---- 二重のガラス球 (頂上に煙突の穴、下端は真鍮の輪に収まる)
    for (const R of [GLOBE_RI, GLOBE_RO]) {
      const theta0 = Math.asin(VENT_R / R);
      const theta1 = Math.acos((COLLAR_TOP - 0.01 - GLOBE_Y) / R);
      const geo = g(new SphereGeometry(R, 96, 64, 0, Math.PI * 2, theta0, theta1 - theta0));
      for (const [side, order] of [
        [BackSide, 1],
        [FrontSide, 30],
      ] as const) {
        const mat = glassMaterial(side);
        this.glass.push(mat);
        this.ownMats.push(mat);
        const m = new Mesh(geo, mat);
        m.position.y = GLOBE_Y;
        m.renderOrder = order;
        this.group.add(m);
      }
    }

    // ---- ガラスを受ける真鍮の輪 (台座の上)
    const rIn = globeRadiusAt(GLOBE_RI, COLLAR_TOP) - 0.05;
    const rOut = globeRadiusAt(GLOBE_RO, COLLAR_TOP) + 0.06;
    const collar = new Mesh(
      g(new LatheGeometry([new Vector2(rIn, BASE_TOP), new Vector2(rIn, COLLAR_TOP - 0.01), new Vector2(rIn + 0.015, COLLAR_TOP), new Vector2(rOut - 0.015, COLLAR_TOP), new Vector2(rOut, COLLAR_TOP - 0.02), new Vector2(rOut + 0.01, BASE_TOP)], 128)),
      mats.brass,
    );
    this.group.add(collar);
    // 空気の取り入れ口 (ろうそくとろうそくの間、輪の内側の台座に開いた穴)
    const holeMat = new MeshBasicMaterial({ color: 0x050302 });
    this.ownMats.push(holeMat);
    const hole = g(new CircleGeometry(0.028, 16));
    for (let k = 0; k < CANDLE_COUNT; k++) {
      const a = ((k + 0.5) * Math.PI * 2) / CANDLE_COUNT;
      const m = new Mesh(hole, holeMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(Math.cos(a) * (rIn - 0.06), BASE_TOP + 0.002, Math.sin(a) * (rIn - 0.06));
      this.group.add(m);
    }

    // ---- 頂上の煙突 (熱い空気の出口) と、雨よけの笠
    const brassTwoSided = mats.brass.clone();
    brassTwoSided.side = DoubleSide;
    this.ownMats.push(brassTwoSided);
    const yIn = GLOBE_Y + Math.sqrt(GLOBE_RI * GLOBE_RI - VENT_R * VENT_R);
    const yOut = GLOBE_Y + Math.sqrt(GLOBE_RO * GLOBE_RO - VENT_R * VENT_R);
    const chimney = new Mesh(g(new CylinderGeometry(VENT_R + 0.012, VENT_R + 0.012, yOut - yIn + 0.12, 32, 1, true)), brassTwoSided);
    chimney.position.y = (yIn + yOut + 0.12) / 2 - 0.02;
    this.group.add(chimney);
    const flange = new Mesh(g(new TorusGeometry(VENT_R + 0.03, 0.02, 8, 32)), mats.brass);
    flange.rotation.x = Math.PI / 2;
    flange.position.y = yOut + 0.005;
    this.group.add(flange);
    const capY = yOut + 0.2;
    const cap = new Mesh(g(new ConeGeometry(VENT_R + 0.08, 0.1, 32, 1, true)), brassTwoSided);
    cap.position.y = capY;
    this.group.add(cap);
    const finial = new Mesh(g(new SphereGeometry(0.03, 12, 8)), mats.brass);
    finial.position.y = capY + 0.07;
    this.group.add(finial);
    const leg = g(new CylinderGeometry(0.006, 0.006, capY - yOut - 0.04, 6));
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3;
      const m = new Mesh(leg, mats.brass);
      m.position.set(Math.cos(a) * (VENT_R + 0.01), (capY + yOut) / 2 - 0.02, Math.sin(a) * (VENT_R + 0.01));
      this.group.add(m);
    }

    // ---- 揚げ管 (ガラス管) と、吸い込み口・出口の真鍮の口金
    const tubeMat = glassMaterial(DoubleSide);
    tubeMat.userData.fade.value = 1;
    this.glass.push(tubeMat);
    this.ownMats.push(tubeMat);
    const mouth = g(new CylinderGeometry(JET_TUBE_R + 0.012, JET_TUBE_R + 0.02, 0.05, 16, 1, true));
    for (const phi of JET_ANGLES) {
      const curve = new Meridian(phi, SNOW_E_BOTTOM + 0.01, SNOW_E_TOP);
      const tube = new Mesh(g(new TubeGeometry(curve, 64, JET_TUBE_R, 10, false)), tubeMat);
      tube.renderOrder = 25;
      this.group.add(tube);
      for (const [e, flip] of [
        [SNOW_E_BOTTOM + 0.02, 0],
        [SNOW_E_TOP, 1],
      ] as const) {
        const m = new Mesh(mouth, mats.brass);
        const p = curve.getPoint((e - (SNOW_E_BOTTOM + 0.01)) / (SNOW_E_TOP - SNOW_E_BOTTOM - 0.01));
        m.position.copy(p);
        // 管の向き (経線の接線) に合わせる
        const tangent = new Vector3(-Math.sin(e) * Math.cos(phi), Math.cos(e), -Math.sin(e) * Math.sin(phi));
        m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), tangent);
        if (flip) m.scale.y = -1;
        this.group.add(m);
      }
    }

    // ---- 雪片 (薄い雲母の片。ろうそくの光を受けて白く見える。自ら光らない)
    this.flakePos = new Float32Array(snow.count * 3);
    const seed = new Float32Array(snow.count);
    for (let i = 0; i < snow.count; i++) seed[i] = ((i * 7919) % 1000) / 1000;
    this.flakeGeo = g(new BufferGeometry());
    this.flakeGeo.setAttribute('position', new BufferAttribute(this.flakePos, 3));
    this.flakeGeo.setAttribute('aSeed', new BufferAttribute(seed, 1));
    this.flakeMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: 400 },
        uLight: { value: 0 },
        uWarm: { value: new Color(1.0, 0.72, 0.45) },
        uCool: { value: new Color(0.32, 0.36, 0.48) },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uScale;
        attribute float aSeed;
        varying float vSeed;
        varying float vNear;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float depth = -mv.z;
          vSeed = aSeed;
          // カメラのすぐそばを通る雪片は見せない (ガラスの向こうにカメラがあるときの大写しを避ける)
          vNear = smoothstep(0.25, 0.8, depth);
          gl_PointSize = clamp((0.022 + 0.014 * aSeed) * uScale / max(depth, 0.1), 1.0, 14.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        uniform vec3 uWarm;
        uniform vec3 uCool;
        varying float vSeed;
        varying float vNear;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.2, length(q));
          // 白い薄片が、ろうそくの暖かい光と窓の青い光を受ける (角度で明るさが少し違う)
          vec3 c = (uWarm * uLight * (0.55 + 0.45 * vSeed) + uCool * 0.3) * 0.55;
          gl_FragColor = vec4(c, a * 0.9 * vNear);
        }`,
    });
    this.ownMats.push(this.flakeMat);
    const flakes = new Points(this.flakeGeo, this.flakeMat);
    flakes.frustumCulled = false;
    flakes.renderOrder = 20;
    this.group.add(flakes);
  }

  update(t: number, camera: Camera & { fov: number }, viewportHeight: number, light: number): void {
    for (let i = 0; i < this.snow.count; i++) {
      this.snow.position(i, t, this.p);
      this.flakePos[i * 3] = this.p.x;
      this.flakePos[i * 3 + 1] = this.p.y;
      this.flakePos[i * 3 + 2] = this.p.z;
    }
    (this.flakeGeo.attributes.position as BufferAttribute).needsUpdate = true;
    this.flakeMat.uniforms.uScale.value = viewportHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.flakeMat.uniforms.uLight.value = light;
    // カメラがガラス面を横切るあいだは、ガラスの映り込みを弱める
    const d = Math.hypot(camera.position.x, camera.position.y - GLOBE_Y, camera.position.z);
    const near = Math.min(Math.abs(d - GLOBE_RI), Math.abs(d - GLOBE_RO));
    const fade = Math.min(1, Math.max(0, (near - 0.15) / 0.5));
    for (const m of this.glass) {
      m.userData.fade.value = fade;
      m.userData.light.value = light;
    }
  }

  dispose(): void {
    for (const x of this.geos) x.dispose();
    for (const m of this.ownMats) m.dispose();
  }
}
