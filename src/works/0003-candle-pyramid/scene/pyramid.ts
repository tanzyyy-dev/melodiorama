import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { discAngle, type Choreography } from '../choreography';
import {
  TIER1_ENGAGE,
  TIER2_ENGAGE,
  clutchLever,
  gearAngle,
  pumpPinionAngle,
  tier1,
  tier2,
} from '../drive';
import {
  BASE_R,
  BASE_TOP,
  BEAM_H,
  BLADE_TILT,
  BLADE_WIDTH,
  CANDLE_COUNT,
  CANDLE_HEIGHT,
  CANDLE_R,
  CANDLE_RADIUS,
  DISC_R,
  DISC_THICK,
  DISC_Y,
  FLAME_ROOT_Y,
  FLAME_Y,
  FRAME_ANGLES,
  FRAME_POST_R,
  FRAME_R,
  GEARS,
  GEAR_PLATE_R,
  GEAR_PLATE_THICK,
  GEAR_THICK,
  IDLER_AXLES,
  MID_BEAM_Y,
  PIN_H,
  PIN_R,
  PUMP_ANGLE,
  PUMP_R,
  PUMP_TEETH,
  RIM_GEAR_Y,
  RIM_TEETH,
  SHAFT_R,
  STOP_ANGLE,
  SLEEVE_A_BOTTOM,
  SLEEVE_A_R,
  SLEEVE_B_R,
  TIER1_R,
  TIER1_Y,
  TIER2_R,
  TIER2_Y,
  TOP_BEAM_Y,
  TOP_Y,
  WHEEL_R,
  WHEEL_Y,
  WICK_LENGTH,
  WICK_TOP,
  candleAngle,
  pitchRadius,
} from '../layout';

export function createMaterials() {
  return {
    walnut: new MeshStandardMaterial({ color: 0x3b2314, roughness: 0.55, metalness: 0 }),
    beech: new MeshStandardMaterial({ color: 0xc9935a, roughness: 0.6, metalness: 0 }),
    lightWood: new MeshStandardMaterial({ color: 0xe0b98a, roughness: 0.65, metalness: 0, side: DoubleSide }),
    brass: new MeshStandardMaterial({ color: 0xc9a04e, metalness: 1, roughness: 0.38 }),
    steel: new MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.34 }),
    /** 円盤 (ヘアライン仕上げの真鍮。点光源の映り込みを柔らかく) */
    discBrass: new MeshStandardMaterial({ color: 0xc09048, metalness: 1, roughness: 0.48 }),
    wax: new MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.5, metalness: 0, emissive: new Color(0xffa060), emissiveIntensity: 0 }),
    green: new MeshStandardMaterial({ color: 0x1f5a35, roughness: 0.6, metalness: 0 }),
    red: new MeshStandardMaterial({ color: 0x9e1f22, roughness: 0.5, metalness: 0 }),
    white: new MeshStandardMaterial({ color: 0xf1ebe0, roughness: 0.55, metalness: 0 }),
    gold: new MeshStandardMaterial({ color: 0xe0b04a, metalness: 1, roughness: 0.25 }),
    skin: new MeshStandardMaterial({ color: 0xe8c09a, roughness: 0.6, metalness: 0 }),
    navy: new MeshStandardMaterial({ color: 0x1d2c5a, roughness: 0.55, metalness: 0 }),
    felt: new MeshStandardMaterial({ color: 0x6a1416, roughness: 1, metalness: 0 }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

/** 旋盤で挽いた形 (エルツ山地の木工人形のような、回転体) */
function turned(points: [number, number][], segments = 24): BufferGeometry {
  return new LatheGeometry(
    points.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
}

function merge(list: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)));
  for (const x of list) x.dispose();
  if (!g) throw new Error('merge failed');
  return g;
}

/** 平歯車 (ピッチ円半径 = モジュール × 歯数 / 2)。厚みの中心が y = 0、軸穴つき */
export function gearGeometry(teeth: number, thick: number, bore: number): BufferGeometry {
  const rp = pitchRadius(teeth);
  const m = rp * 2 / teeth;
  const ra = rp + m;
  const rd = rp - 1.25 * m;
  const shape = new Shape();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const w = (Math.PI * 2) / teeth;
    const pts: [number, number][] = [
      [rd, a - w * 0.5],
      [rd, a - w * 0.27],
      [ra, a - w * 0.13],
      [ra, a + w * 0.13],
      [rd, a + w * 0.27],
    ];
    pts.forEach(([r, b], k) => {
      const x = Math.cos(b) * r;
      const y = Math.sin(b) * r;
      if (i === 0 && k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  if (bore > 0) {
    const hole = new Shape();
    hole.absarc(0, 0, bore, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thick / 2, 0);
  return geo;
}

/**
 * 炎: 芯の先に根元を固定し、鉛直に立ったままカメラの方へ向く四角形に、涙形の明るさを描く (光源そのもの)。
 * 根元が芯から離れないよう、画面に正対させず、世界の上向きを軸にして回すだけにする。
 */
function flameMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uSeed: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 toCam = cameraPosition - root;
        toCam.y = 0.0;
        float l = length(toCam);
        vec3 side = l > 1e-4 ? vec3(toCam.z, 0.0, -toCam.x) / l : vec3(1.0, 0.0, 0.0);
        vec2 scale = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
        vec3 p = root + side * position.x * scale.x + vec3(0.0, 1.0, 0.0) * (position.y + 0.5) * scale.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        // 揺らぎ (室内の空気の流れ。演奏とは関係しない環境の動き)。根元は芯に付いたまま、先だけが揺れる
        float sway = sin(uTime * 7.0 + uSeed) * 0.05 + sin(uTime * 13.0 + uSeed * 2.0) * 0.025;
        float y = p.y * 0.5 + 0.5;
        p.x -= sway * y * y * 2.0;
        float w = mix(0.42, 0.0, pow(y, 1.4)) * smoothstep(0.0, 0.18, y) + 0.06 * smoothstep(0.25, 0.0, y);
        float d = abs(p.x) / max(w, 1e-3);
        float body = smoothstep(1.0, 0.3, d) * smoothstep(1.0, 0.75, y);
        float core = smoothstep(0.6, 0.0, d) * smoothstep(0.55, 0.15, y) * smoothstep(0.0, 0.2, y);
        vec3 col = vec3(1.0, 0.55, 0.18) * body * 1.6 + vec3(1.0, 0.85, 0.55) * core * 2.4;
        // 芯のまわりの青い部分
        col += vec3(0.2, 0.3, 1.0) * smoothstep(0.5, 0.0, d) * smoothstep(0.22, 0.05, y) * 0.6;
        vec2 q = vec2(p.x * 1.4, p.y + 0.3);
        float halo = exp(-dot(q, q) * 2.5) * 0.12;
        col += vec3(1.0, 0.6, 0.25) * halo;
        gl_FragColor = vec4(col * uLevel, 1.0);
      }`,
  });
}

interface Spinner {
  obj: Object3D;
  angle: (t: number) => number;
}

/**
 * クリスマスピラミッド。
 * ・台座 (ろうそく 8 本) と、そこから立つ固定の枠 (4 本の柱と 2 段の十字の梁)
 * ・主軸: 羽根車 (ろうそくの上昇気流で回る)・最下段の真鍮の円盤オルゴール (ピン)・2 つの駆動歯車
 * ・下段: 主軸のまわりを回る中央の柱 (赤い螺旋の飾り) と、木の人形の段
 * ・上段: 主軸のまわりを回る細い筒と、天使の段
 * ・梁に吊った歯車箱 (中間歯車) と、止め車のカムからクラッチへ伸びる操作棒
 * ・円盤の縁の歯車で回る、雪を吹き上げるポンプ
 */
export class Pyramid {
  readonly group = new Group();
  /** 主軸とともに回る部分 (軸・円盤・羽根車・星・駆動歯車) */
  readonly rotor = new Group();
  /** 下段 (中央の柱と人形の段) */
  readonly tierA = new Group();
  /** 上段 */
  readonly tierB = new Group();
  private readonly spinners: Spinner[] = [];
  private readonly geos: BufferGeometry[] = [];
  private readonly flames: { mesh: Mesh; mat: ShaderMaterial }[] = [];
  private readonly lights: PointLight[] = [];
  private readonly ownMats: Material[] = [];
  private readonly flameGeo = new PlaneGeometry(1, 1);
  private readonly rods: { vertical: Mesh; horizontal: Mesh; engage: number; baseY: number; along: Vector3; base: Vector3 }[] = [];
  private readonly clutchGears: { obj: Object3D; baseY: number; engage: number }[] = [];

  constructor(
    private readonly choreo: Choreography,
    readonly mats: Materials,
  ) {
    const g = <T extends BufferGeometry>(x: T) => (this.geos.push(x), x);
    this.group.add(this.rotor, this.tierA, this.tierB);

    // ---- 台座 (挽いた胡桃材の丸い台)
    const base = new Mesh(
      g(turned([[0, 0], [BASE_R + 0.08, 0], [BASE_R + 0.1, 0.05], [BASE_R + 0.02, 0.09], [BASE_R, 0.2], [BASE_R + 0.03, 0.26], [BASE_R - 0.04, BASE_TOP], [0, BASE_TOP]], 96)),
      mats.walnut,
    );
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);
    const pivot = new Mesh(g(new CylinderGeometry(0.12, 0.15, 0.08, 20)), mats.brass);
    pivot.position.y = BASE_TOP + 0.04;
    this.group.add(pivot);

    // ---- ろうそく
    const holder = g(turned([[0, 0], [0.13, 0], [0.14, 0.02], [0.08, 0.035], [0.075, 0.06], [0, 0.06]], 20));
    const candle = g(new CylinderGeometry(CANDLE_RADIUS, CANDLE_RADIUS, CANDLE_HEIGHT, 16));
    const wick = g(new CylinderGeometry(0.004, 0.005, WICK_LENGTH, 6));
    const wickMat = new MeshStandardMaterial({ color: 0x1a1410, roughness: 1 });
    this.ownMats.push(wickMat);
    for (let i = 0; i < CANDLE_COUNT; i++) {
      const a = candleAngle(i);
      const x = Math.cos(a) * CANDLE_R;
      const z = Math.sin(a) * CANDLE_R;
      const h = new Mesh(holder, mats.brass);
      h.position.set(x, BASE_TOP, z);
      this.group.add(h);
      const c = new Mesh(candle, mats.wax);
      c.position.set(x, BASE_TOP + 0.06 + CANDLE_HEIGHT / 2, z);
      c.castShadow = true;
      this.group.add(c);
      const w = new Mesh(wick, wickMat);
      w.position.set(x, WICK_TOP - WICK_LENGTH / 2, z);
      this.group.add(w);
      const mat = flameMaterial();
      mat.uniforms.uSeed.value = i * 2.3;
      this.ownMats.push(mat);
      const f = new Mesh(this.flameGeo, mat);
      // 炎の根元を芯の先に置く (四角形の下辺が根元)
      f.position.set(x, FLAME_ROOT_Y, z);
      f.scale.set(0.13, 0.28, 1);
      f.renderOrder = 10;
      f.frustumCulled = false;
      this.group.add(f);
      this.flames.push({ mesh: f, mat });
    }
    // ろうそくの明かり: 2 本ずつを 1 つの点光源で代表させる (端末の負荷のため)
    for (let k = 0; k < CANDLE_COUNT / 2; k++) {
      const a = candleAngle(k * 2) + Math.PI / CANDLE_COUNT;
      const l = new PointLight(0xffa557, 0, 10, 2);
      l.position.set(Math.cos(a) * CANDLE_R * 0.95, FLAME_Y + 0.05, Math.sin(a) * CANDLE_R * 0.95);
      this.lights.push(l);
      this.group.add(l);
    }

    this.buildFrame(g);
    this.buildRotor(g);
    this.buildTiers(g);
    this.buildGearboxes(g);
    this.buildPump(g);
    this.buildControlRods(g);
  }

  /** 固定の枠: 4 本の柱、2 段の十字の梁、梁の中央の地板 */
  private buildFrame(g: <T extends BufferGeometry>(x: T) => T): void {
    const mats = this.mats;
    const postH = TOP_BEAM_Y + BEAM_H / 2 - BASE_TOP;
    const post = g(turned([[0, 0], [FRAME_POST_R + 0.03, 0], [FRAME_POST_R + 0.03, 0.05], [FRAME_POST_R, 0.08], [FRAME_POST_R, postH - 0.02], [FRAME_POST_R + 0.012, postH], [0, postH]], 16));
    for (const a of FRAME_ANGLES) {
      const m = new Mesh(post, mats.walnut);
      m.position.set(Math.cos(a) * FRAME_R, BASE_TOP, Math.sin(a) * FRAME_R);
      m.castShadow = true;
      this.group.add(m);
    }
    const beam = g(new BoxGeometry(FRAME_R * 2 + 0.1, BEAM_H, BEAM_H));
    const plate = g(new CylinderGeometry(GEAR_PLATE_R, GEAR_PLATE_R, GEAR_PLATE_THICK, 48));
    const collar = g(new CylinderGeometry(0.07, 0.07, BEAM_H + 0.02, 20));
    for (const y of [MID_BEAM_Y, TOP_BEAM_Y]) {
      for (const a of [FRAME_ANGLES[0], FRAME_ANGLES[1]]) {
        const b = new Mesh(beam, mats.walnut);
        b.position.y = y;
        b.rotation.y = -a;
        b.castShadow = true;
        this.group.add(b);
      }
      const p = new Mesh(plate, mats.brass);
      p.position.y = y - BEAM_H / 2 - GEAR_PLATE_THICK / 2;
      this.group.add(p);
      const c = new Mesh(collar, mats.brass);
      c.position.y = y;
      this.group.add(c);
    }
  }

  /** 主軸と、それに固定された円盤・羽根車・星・駆動歯車 */
  private buildRotor(g: <T extends BufferGeometry>(x: T) => T): void {
    const mats = this.mats;
    const choreo = this.choreo;
    const shaft = new Mesh(g(new CylinderGeometry(SHAFT_R, SHAFT_R, TOP_Y - BASE_TOP - 0.06, 12)), mats.steel);
    shaft.position.y = (TOP_Y + BASE_TOP + 0.06) / 2;
    this.rotor.add(shaft);

    // 円盤オルゴール (真鍮)。同心円の刻みは、ピンの通り道 (=歯の位置) を示す
    const disc = new Mesh(g(new CylinderGeometry(DISC_R, DISC_R, DISC_THICK, 96)), mats.discBrass);
    disc.position.y = DISC_Y - DISC_THICK / 2;
    disc.receiveShadow = true;
    this.rotor.add(disc);
    // 縁の下の歯車 (ポンプを回す)
    const rim = new Mesh(g(gearGeometry(RIM_TEETH, 0.02, DISC_R - 0.08)), mats.brass);
    rim.position.y = RIM_GEAR_Y;
    this.rotor.add(rim);
    // 円盤と縁の歯車をつなぐ短い筒
    const webTop = DISC_Y - DISC_THICK;
    const webBottom = RIM_GEAR_Y;
    const web = new Mesh(g(new CylinderGeometry(DISC_R - 0.075, DISC_R - 0.075, webTop - webBottom, 96, 1, true)), mats.brass);
    web.position.y = (webTop + webBottom) / 2;
    this.rotor.add(web);
    const grooveMat = new MeshStandardMaterial({ color: 0x8a6a34, metalness: 1, roughness: 0.45 });
    this.ownMats.push(grooveMat);
    const radii = [...new Set(choreo.teeth.map((t) => t.tipR.toFixed(4)))].map(Number);
    for (const r of radii) {
      const ring = new Mesh(g(new TorusGeometry(r, 0.0025, 4, 128)), grooveMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = DISC_Y + 0.0005;
      this.rotor.add(ring);
    }
    const hub = new Mesh(g(new CylinderGeometry(0.16, 0.2, 0.08, 24)), mats.beech);
    hub.position.y = DISC_Y + 0.04;
    this.rotor.add(hub);
    // 中央の柱を受ける軸受け (玉軸受け。柱は主軸のまわりを自由に回る)
    const bearing = new Mesh(g(new CylinderGeometry(0.1, 0.1, SLEEVE_A_BOTTOM - DISC_Y - 0.08, 20)), mats.brass);
    bearing.position.y = (SLEEVE_A_BOTTOM + DISC_Y + 0.08) / 2;
    this.rotor.add(bearing);

    // ピン (1 節分。円盤とともに回る)
    const pinGeo = g(new CylinderGeometry(PIN_R, PIN_R * 1.2, PIN_H, 8));
    const pins = new InstancedMesh(pinGeo, mats.steel, choreo.pins.length);
    const m = new Matrix4();
    choreo.pins.forEach((p, i) => {
      m.makeTranslation(Math.cos(p.angle) * p.radius, DISC_Y + PIN_H / 2, Math.sin(p.angle) * p.radius);
      pins.setMatrixAt(i, m);
    });
    pins.instanceMatrix.needsUpdate = true;
    this.rotor.add(pins);
    // 止めピン (円盤の縁から外へ突き出る。1 回転に 1 度、止め車を 1 歯送る)
    const stopPin = new Mesh(g(new CylinderGeometry(0.012, 0.012, 0.1, 8)), mats.steel);
    stopPin.rotation.z = Math.PI / 2;
    const sa = choreo.stopPinAngle;
    stopPin.position.set(Math.cos(sa) * (DISC_R + 0.03), DISC_Y - DISC_THICK / 2, Math.sin(sa) * (DISC_R + 0.03));
    stopPin.rotation.y = -sa;
    this.rotor.add(stopPin);

    // 駆動歯車 (主軸に固定): 中段の歯車箱の p1、上の歯車箱の p2
    for (const spec of [GEARS.p1, GEARS.p2]) {
      const gear = new Mesh(g(gearGeometry(spec.teeth, GEAR_THICK, SHAFT_R)), mats.brass);
      gear.position.y = spec.y;
      this.rotor.add(gear);
    }

    // 羽根車: 12 枚の傾いた羽根。ろうそくの真上まで届き、上昇気流を受けて回る
    const blade = g(new BoxGeometry(WHEEL_R - 0.35, 0.01, BLADE_WIDTH));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      const pivotObj = new Group();
      pivotObj.rotation.y = -a;
      pivotObj.position.y = WHEEL_Y;
      const b = new Mesh(blade, mats.lightWood);
      b.position.x = (WHEEL_R + 0.35) / 2;
      b.rotation.x = BLADE_TILT; // 羽根の傾き (上昇気流を回転に変える)
      b.castShadow = true;
      pivotObj.add(b);
      this.rotor.add(pivotObj);
    }
    const wheelHub = new Mesh(g(new CylinderGeometry(0.36, 0.36, 0.06, 32)), mats.beech);
    wheelHub.position.y = WHEEL_Y;
    this.rotor.add(wheelHub);
    const star = new Mesh(g(starShape(0.26, 0.11, 0.05)), mats.gold);
    star.position.y = TOP_Y + 0.12;
    this.rotor.add(star);
  }

  /** 下段 (中央の柱と人形の段) と上段。どちらも主軸のまわりを自由に回る */
  private buildTiers(g: <T extends BufferGeometry>(x: T) => T): void {
    const mats = this.mats;
    const feltT = 0.006;
    // 中央の柱: 挽いた木の柱に、赤い螺旋の飾り (回ると縞が昇って見える)
    const colTop = GEARS.s1.y - GEAR_THICK / 2 - feltT;
    const colH = colTop - SLEEVE_A_BOTTOM;
    const R = SLEEVE_A_R;
    const column = new Mesh(
      g(turned([[0.04, 0], [R + 0.03, 0], [R + 0.03, 0.04], [R, 0.07], [R, colH - 0.07], [R + 0.025, colH - 0.04], [R + 0.025, colH], [0.04, colH]], 28)),
      mats.white,
    );
    column.position.y = SLEEVE_A_BOTTOM;
    column.castShadow = true;
    this.tierA.add(column);
    const turns = 5;
    const pts: Vector3[] = [];
    for (let i = 0; i <= 200; i++) {
      const u = i / 200;
      const a = u * turns * Math.PI * 2;
      pts.push(new Vector3(Math.cos(a) * R, SLEEVE_A_BOTTOM + 0.08 + u * (colH - 0.16), Math.sin(a) * R));
    }
    const ribbon = new Mesh(g(new TubeGeometry(new CatmullRomCurve3(pts), 400, 0.016, 6, false)), mats.red);
    this.tierA.add(ribbon);
    // クラッチの摩擦材 (柱の上端のフェルト)
    const felt = new Mesh(g(new CylinderGeometry(pitchRadius(GEARS.s1.teeth) * 0.8, pitchRadius(GEARS.s1.teeth) * 0.8, feltT, 24)), mats.felt);
    felt.position.y = colTop + feltT / 2;
    this.tierA.add(felt);

    // 上段の筒: 板の下から、上の歯車箱の s2 の下まで
    const tubeTop = GEARS.s2.y - GEAR_THICK / 2 - feltT;
    const tubeBottom = TIER2_Y - 0.1;
    const tube = new Mesh(g(new CylinderGeometry(SLEEVE_B_R, SLEEVE_B_R, tubeTop - tubeBottom, 20)), mats.beech);
    tube.position.y = (tubeTop + tubeBottom) / 2;
    this.tierB.add(tube);
    const feltB = new Mesh(g(new CylinderGeometry(pitchRadius(GEARS.s2.teeth) * 0.8, pitchRadius(GEARS.s2.teeth) * 0.8, feltT, 20)), mats.felt);
    feltB.position.y = tubeTop + feltT / 2;
    this.tierB.add(feltB);
    const hubB = new Mesh(g(new CylinderGeometry(0.09, 0.11, 0.08, 20)), mats.beech);
    hubB.position.y = TIER2_Y - 0.06;
    this.tierB.add(hubB);

    // 段の板と縁
    for (const [grp, y, r] of [
      [this.tierA, TIER1_Y, TIER1_R],
      [this.tierB, TIER2_Y, TIER2_R],
    ] as const) {
      const plate = new Mesh(g(new CylinderGeometry(r, r, 0.04, 64)), mats.beech);
      plate.position.y = y - 0.02;
      plate.castShadow = true;
      plate.receiveShadow = true;
      grp.add(plate);
      const rim = new Mesh(g(new TorusGeometry(r, 0.018, 6, 64)), mats.walnut);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = y;
      grp.add(rim);
    }

    // 人形 (旋盤で挽いた木の人形)
    const tree = merge([
      turned([[0, 0], [0.03, 0], [0.03, 0.06], [0, 0.06]], 10),
      turned([[0, 0.05], [0.17, 0.06], [0.08, 0.2], [0.13, 0.2], [0.05, 0.33], [0.09, 0.33], [0, 0.48]], 20),
    ]);
    this.geos.push(tree);
    const robe = g(turned([[0, 0], [0.09, 0], [0.085, 0.03], [0.06, 0.2], [0.045, 0.24], [0, 0.25]], 20));
    const head = g(new SphereGeometry(0.05, 16, 12));
    const cap = g(new ConeGeometry(0.045, 0.08, 14));
    const wing = g(new SphereGeometry(0.06, 12, 8));
    const haloGeo = g(new TorusGeometry(0.04, 0.006, 6, 20));
    const starGeo = g(starShape(0.08, 0.035, 0.02));
    const figure = (parent: Object3D, a: number, r: number, y: number, kind: 'tree' | 'caroler' | 'angel', tint: MeshStandardMaterial) => {
      const grp = new Group();
      grp.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      // 回転の外側を向く
      grp.rotation.y = -a + Math.PI / 2;
      if (kind === 'tree') {
        const t = new Mesh(tree, mats.green);
        t.castShadow = true;
        grp.add(t);
        const s = new Mesh(starGeo, mats.gold);
        s.position.y = 0.5;
        s.scale.setScalar(0.5);
        grp.add(s);
      } else {
        const body = new Mesh(robe, kind === 'angel' ? mats.white : tint);
        body.castShadow = true;
        grp.add(body);
        const hd = new Mesh(head, mats.skin);
        hd.position.y = 0.29;
        grp.add(hd);
        if (kind === 'caroler') {
          const c = new Mesh(cap, tint === mats.red ? mats.green : mats.red);
          c.position.y = 0.36;
          grp.add(c);
        } else {
          for (const side of [-1, 1]) {
            const w = new Mesh(wing, mats.gold);
            w.scale.set(0.25, 1.2, 0.9);
            w.position.set(side * 0.035, 0.2, -0.06);
            w.rotation.y = side * 0.5;
            grp.add(w);
          }
          const halo = new Mesh(haloGeo, mats.gold);
          halo.position.y = 0.36;
          halo.rotation.x = Math.PI / 2;
          grp.add(halo);
        }
      }
      parent.add(grp);
    };
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      if (i % 2 === 0) figure(this.tierA, a, TIER1_R - 0.25, TIER1_Y, 'tree', mats.green);
      else figure(this.tierA, a, TIER1_R - 0.22, TIER1_Y, 'caroler', i % 4 === 1 ? mats.red : mats.navy);
    }
    for (let i = 0; i < 4; i++) {
      figure(this.tierB, (i * Math.PI) / 2 + Math.PI / 4, TIER2_R - 0.25, TIER2_Y, 'angel', mats.white);
      figure(this.tierB, (i * Math.PI) / 2, TIER2_R - 0.3, TIER2_Y, 'tree', mats.green);
    }
  }

  /** 梁の地板に吊った中間歯車と、筒の上で空回りするクラッチの入力歯車 */
  private buildGearboxes(g: <T extends BufferGeometry>(x: T) => T): void {
    const mats = this.mats;
    const axleGeo = g(new CylinderGeometry(0.008, 0.008, 1, 8));
    const addIdler = (axle: { x: number; z: number }, body: 'idlerA' | 'idlerC' | 'idlerD', specs: { teeth: number; y: number }[], topY: number) => {
      const grp = new Group();
      grp.position.set(axle.x, 0, axle.z);
      const low = Math.min(...specs.map((s) => s.y)) - GEAR_THICK / 2 - 0.006;
      const a = new Mesh(axleGeo, mats.steel);
      a.scale.y = topY - low;
      a.position.y = (topY + low) / 2;
      this.group.add(a);
      a.position.x = axle.x;
      a.position.z = axle.z;
      for (const s of specs) {
        const gear = new Mesh(g(gearGeometry(s.teeth, GEAR_THICK, 0.008)), mats.brass);
        gear.position.y = s.y;
        grp.add(gear);
      }
      this.group.add(grp);
      this.spinners.push({ obj: grp, angle: (t) => gearAngle(body, t) });
    };
    const midPlate = MID_BEAM_Y - BEAM_H / 2 - GEAR_PLATE_THICK;
    const topPlate = TOP_BEAM_Y - BEAM_H / 2 - GEAR_PLATE_THICK;
    addIdler(IDLER_AXLES.idlerA, 'idlerA', [GEARS.a1, GEARS.a2], midPlate);
    addIdler(IDLER_AXLES.idlerA2, 'idlerA', [GEARS.a1, GEARS.a2], midPlate);
    addIdler(IDLER_AXLES.idlerC, 'idlerC', [GEARS.c1, GEARS.c2], topPlate);
    addIdler(IDLER_AXLES.idlerD, 'idlerD', [GEARS.d1, GEARS.d2], topPlate);
    // クラッチの入力側 (歯車箱の出口の歯車。筒の上に遊んで、クラッチが入ると筒を回す)
    for (const [spec, body, engage] of [
      [GEARS.s1, 'clutchA', TIER1_ENGAGE],
      [GEARS.s2, 'clutchB', TIER2_ENGAGE],
    ] as const) {
      const grp = new Group();
      const gear = new Mesh(g(gearGeometry(spec.teeth, GEAR_THICK, SHAFT_R + 0.004)), mats.brass);
      grp.add(gear);
      grp.position.y = spec.y;
      this.group.add(grp);
      this.spinners.push({ obj: grp, angle: (t) => gearAngle(body, t) });
      this.clutchGears.push({ obj: grp, baseY: spec.y, engage });
    }
  }

  /** 雪を吹き上げるポンプ: 円盤の縁の歯車に噛む小歯車と、台座の上のポンプ */
  private buildPump(g: <T extends BufferGeometry>(x: T) => T): void {
    const mats = this.mats;
    const x = Math.cos(PUMP_ANGLE) * PUMP_R;
    const z = Math.sin(PUMP_ANGLE) * PUMP_R;
    const housingH = RIM_GEAR_Y - 0.02 - BASE_TOP;
    const housing = new Mesh(g(turned([[0, 0], [0.11, 0], [0.11, 0.02], [0.095, 0.03], [0.095, housingH - 0.03], [0.06, housingH], [0, housingH]], 24)), mats.brass);
    housing.position.set(x, BASE_TOP, z);
    this.group.add(housing);
    const pinion = new Group();
    pinion.position.set(x, RIM_GEAR_Y, z);
    const gear = new Mesh(g(gearGeometry(PUMP_TEETH, 0.02, 0.008)), mats.steel);
    pinion.add(gear);
    this.group.add(pinion);
    this.spinners.push({ obj: pinion, angle: pumpPinionAngle });
  }

  /** 止め車のカムから、2 つのクラッチへ伸びる操作棒 (柱に沿って上がり、梁に沿って中央へ) */
  private buildControlRods(g: <T extends BufferGeometry>(x: T) => T): void {
    const mats = this.mats;
    const a = FRAME_ANGLES[1];
    const rr = FRAME_R - FRAME_POST_R - 0.025;
    const base = new Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    const along = new Vector3(-Math.cos(a), 0, -Math.sin(a));
    const rodGeo = g(new CylinderGeometry(0.007, 0.007, 1, 6));
    [
      [MID_BEAM_Y, TIER1_ENGAGE, 0],
      [TOP_BEAM_Y, TIER2_ENGAGE, 1],
    ].forEach(([y, engage, k]) => {
      const off = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar((k - 0.5) * 0.03);
      const v = new Mesh(rodGeo, mats.steel);
      const h0 = BASE_TOP + 0.05;
      const h1 = y - BEAM_H / 2 - 0.012;
      v.scale.y = h1 - h0;
      v.position.set(base.x + off.x, (h0 + h1) / 2, base.z + off.z);
      this.group.add(v);
      const hLen = rr - GEAR_PLATE_R - 0.02;
      const h = new Mesh(rodGeo, mats.steel);
      h.scale.y = hLen;
      h.rotation.z = Math.PI / 2;
      h.rotation.y = -a;
      h.position.set(base.x + off.x + along.x * hLen / 2, h1, base.z + off.z + along.z * hLen / 2);
      this.group.add(h);
      this.rods.push({ vertical: v, horizontal: h, engage, baseY: (h0 + h1) / 2, along, base: h.position.clone() });
    });
    // 止め車の軸 (櫛の横) からこの柱の根元へ伸びる連結棒 (台座の上。止め車のカムの動きを伝える)
    const sr = DISC_R + 0.08;
    const sx = Math.cos(STOP_ANGLE) * sr;
    const sz = Math.sin(STOP_ANGLE) * sr;
    const span = Math.hypot(base.x - sx, base.z - sz);
    const link = new Mesh(g(new BoxGeometry(span, 0.014, 0.02)), mats.brass);
    link.position.set((base.x + sx) / 2, BASE_TOP + 0.03, (base.z + sz) / 2);
    link.rotation.y = -Math.atan2(base.z - sz, base.x - sx);
    this.group.add(link);
    const foot = new Mesh(g(new BoxGeometry(0.05, 0.05, 0.06)), mats.brass);
    foot.position.set(base.x, BASE_TOP + 0.03, base.z);
    foot.rotation.y = -a;
    this.group.add(foot);
  }

  update(t: number, ambientTime: number): void {
    this.rotor.rotation.y = -discAngle(t);
    this.tierA.rotation.y = -tier1(t).angle;
    this.tierB.rotation.y = -tier2(t).angle;
    for (const s of this.spinners) s.obj.rotation.y = -s.angle(t);
    for (const c of this.clutchGears) c.obj.position.y = c.baseY - 0.004 * clutchLever(t, c.engage);
    for (const r of this.rods) {
      const u = clutchLever(t, r.engage);
      r.vertical.position.y = r.baseY + 0.02 * u;
      r.horizontal.position.set(r.base.x + r.along.x * 0.02 * u, r.base.y, r.base.z + r.along.z * 0.02 * u);
    }

    let total = 0;
    this.flames.forEach((f, i) => {
      const level = this.choreo.candleLevel(i, t);
      total += level;
      f.mat.uniforms.uLevel.value = level;
      f.mat.uniforms.uTime.value = ambientTime;
      const flick = 1 + 0.06 * Math.sin(ambientTime * 9 + i * 2.3);
      f.mesh.scale.set(0.13 * (0.6 + 0.4 * level), 0.28 * (0.5 + 0.5 * level) * flick, 1);
      f.mesh.visible = level > 0.001;
    });
    this.mats.wax.emissiveIntensity = 0.05 * (total / CANDLE_COUNT);
    this.lights.forEach((l, k) => {
      const level = (this.choreo.candleLevel(k * 2, t) + this.choreo.candleLevel(k * 2 + 1, t)) / 2;
      l.intensity = 1.6 * level * (1 + 0.05 * Math.sin(ambientTime * 8 + k * 1.7));
    });
  }

  dispose(): void {
    for (const x of this.geos) x.dispose();
    this.flameGeo.dispose();
    for (const m of this.ownMats) m.dispose();
  }
}

/** 5 つの角を持つ平たい星 */
function starShape(outer: number, inner: number, depth: number): BufferGeometry {
  const pts: Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  const positions: number[] = [];
  const push = (x: number, y: number, z: number) => positions.push(x, y, z);
  for (let i = 0; i < 10; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 10];
    // 前後 2 面の三角形 (中心が少し盛り上がる)
    push(0, 0, depth);
    push(a.x, a.y, 0);
    push(b.x, b.y, 0);
    push(0, 0, -depth);
    push(b.x, b.y, 0);
    push(a.x, a.y, 0);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}
