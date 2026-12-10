import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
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
  SphereGeometry,
  TorusGeometry,
  Vector2,
  BufferGeometry,
  Float32BufferAttribute,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { discAngle, type Choreography } from '../choreography';
import {
  BASE_R,
  BASE_TOP,
  CANDLE_COUNT,
  CANDLE_HEIGHT,
  CANDLE_R,
  CANDLE_RADIUS,
  DISC_R,
  DISC_THICK,
  DISC_Y,
  FLAME_Y,
  PIN_H,
  PIN_R,
  SHAFT_R,
  TIER1_R,
  TIER1_Y,
  TIER2_R,
  TIER2_Y,
  TOP_Y,
  WHEEL_R,
  WHEEL_Y,
  candleAngle,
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

/** 炎: カメラに向く四角形に、涙形の明るさを描く (光源そのもの) */
function flameMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uSeed: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 scale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), 1.0);
        mv.xy += position.xy * scale.xy;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        // 揺らぎ (室内の空気の流れ。演奏とは関係しない環境の動き)
        float sway = sin(uTime * 7.0 + uSeed) * 0.05 + sin(uTime * 13.0 + uSeed * 2.0) * 0.025;
        p.x -= sway * (p.y + 1.0);
        float y = p.y * 0.5 + 0.5;
        float w = mix(0.42, 0.0, pow(y, 1.4)) * smoothstep(0.0, 0.18, y) + 0.06 * smoothstep(0.25, 0.0, y);
        float d = abs(p.x) / max(w, 1e-3);
        float body = smoothstep(1.0, 0.3, d) * smoothstep(1.0, 0.75, y);
        float core = smoothstep(0.6, 0.0, d) * smoothstep(0.55, 0.15, y) * smoothstep(0.0, 0.2, y);
        vec3 col = vec3(1.0, 0.55, 0.18) * body * 1.6 + vec3(1.0, 0.85, 0.55) * core * 2.4;
        // 芯のまわりの青い部分
        col += vec3(0.2, 0.3, 1.0) * smoothstep(0.5, 0.0, d) * smoothstep(0.22, 0.05, y) * 0.6;
        float halo = exp(-dot(p * vec2(1.4, 1.0), p * vec2(1.4, 1.0)) * 2.5) * 0.12;
        col += vec3(1.0, 0.6, 0.25) * halo;
        gl_FragColor = vec4(col * uLevel, 1.0);
      }`,
  });
}

/**
 * クリスマスピラミッド。台座 (ろうそく 8 本) と、ろうそくの上昇気流で回る羽根車・軸・
 * 2 段の回り舞台 (木彫りの人形)・最下段の真鍮の円盤オルゴール (ピン)。
 */
export class Pyramid {
  readonly group = new Group();
  /** 回転する部分 (軸・円盤・段・羽根車) */
  readonly rotor = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly flames: { mesh: Mesh; mat: ShaderMaterial }[] = [];
  private readonly lights: PointLight[] = [];
  private readonly ownMats: Material[] = [];
  private readonly flameGeo = new PlaneGeometry(1, 1);

  constructor(
    private readonly choreo: Choreography,
    readonly mats: Materials,
  ) {
    const g = <T extends BufferGeometry>(x: T) => (this.geos.push(x), x);
    this.group.add(this.rotor);

    // ---- 台座 (八角形の胡桃材) とろうそく
    const base = new Mesh(g(new CylinderGeometry(BASE_R, BASE_R + 0.06, BASE_TOP, 8)), mats.walnut);
    base.position.y = BASE_TOP / 2;
    base.rotation.y = Math.PI / 8;
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);
    const pivot = new Mesh(g(new CylinderGeometry(0.12, 0.15, 0.08, 20)), mats.brass);
    pivot.position.y = BASE_TOP + 0.04;
    this.group.add(pivot);

    const holder = g(turned([[0, 0], [0.13, 0], [0.14, 0.02], [0.08, 0.035], [0.075, 0.06], [0, 0.06]], 20));
    const candle = g(new CylinderGeometry(CANDLE_RADIUS, CANDLE_RADIUS, CANDLE_HEIGHT, 16));
    const wick = g(new CylinderGeometry(0.004, 0.004, 0.035, 6));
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
      w.position.set(x, BASE_TOP + 0.06 + CANDLE_HEIGHT + 0.017, z);
      this.group.add(w);
      const mat = flameMaterial();
      mat.uniforms.uSeed.value = i * 2.3;
      this.ownMats.push(mat);
      const f = new Mesh(this.flameGeo, mat);
      f.position.set(x, FLAME_Y + 0.03, z);
      f.scale.set(0.09, 0.2, 1);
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

    // ---- 回転部分
    const shaft = new Mesh(g(new CylinderGeometry(SHAFT_R, SHAFT_R, TOP_Y - BASE_TOP - 0.06, 16)), mats.brass);
    shaft.position.y = (TOP_Y + BASE_TOP + 0.06) / 2;
    this.rotor.add(shaft);

    // 円盤オルゴール (真鍮)。同心円の刻みは、ピンの通り道 (=歯の位置) を示す
    const disc = new Mesh(g(new CylinderGeometry(DISC_R, DISC_R, DISC_THICK, 96)), mats.discBrass);
    disc.position.y = DISC_Y - DISC_THICK / 2;
    disc.receiveShadow = true;
    this.rotor.add(disc);
    const grooveMat = new MeshStandardMaterial({ color: 0x8a6a34, metalness: 1, roughness: 0.45 });
    this.ownMats.push(grooveMat);
    const radii = [...new Set(choreo.teeth.map((t) => t.tipR.toFixed(4)))].map(Number);
    for (const r of radii) {
      const ring = new Mesh(g(new TorusGeometry(r, 0.0025, 4, 128)), grooveMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = DISC_Y + 0.0005;
      this.rotor.add(ring);
    }
    const hub = new Mesh(g(new CylinderGeometry(0.22, 0.26, 0.08, 24)), mats.beech);
    hub.position.y = DISC_Y + 0.04;
    this.rotor.add(hub);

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

    // 上の 2 段 (薄い板と縁)
    for (const [y, r] of [
      [TIER1_Y, TIER1_R],
      [TIER2_Y, TIER2_R],
    ]) {
      const plate = new Mesh(g(new CylinderGeometry(r, r, 0.04, 64)), mats.beech);
      plate.position.y = y - 0.02;
      plate.castShadow = true;
      plate.receiveShadow = true;
      this.rotor.add(plate);
      const rim = new Mesh(g(new TorusGeometry(r, 0.018, 6, 64)), mats.walnut);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = y;
      this.rotor.add(rim);
    }

    // 人形 (旋盤で挽いた木の人形)
    const tree = merge([
      g(turned([[0, 0], [0.03, 0], [0.03, 0.06], [0, 0.06]], 10)),
      (() => {
        const c = turned([[0, 0.05], [0.17, 0.06], [0.08, 0.2], [0.13, 0.2], [0.05, 0.33], [0.09, 0.33], [0, 0.48]], 20);
        return c;
      })(),
    ]);
    this.geos.push(tree);
    const robe = g(turned([[0, 0], [0.09, 0], [0.085, 0.03], [0.06, 0.2], [0.045, 0.24], [0, 0.25]], 20));
    const head = g(new SphereGeometry(0.05, 16, 12));
    const cap = g(new ConeGeometry(0.045, 0.08, 14));
    const wing = g(new SphereGeometry(0.06, 12, 8));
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
          const halo = new Mesh(g(new TorusGeometry(0.04, 0.006, 6, 20)), mats.gold);
          halo.position.y = 0.36;
          halo.rotation.x = Math.PI / 2;
          grp.add(halo);
        }
      }
      parent.add(grp);
    };
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      if (i % 2 === 0) figure(this.rotor, a, TIER1_R - 0.25, TIER1_Y, 'tree', mats.green);
      else figure(this.rotor, a, TIER1_R - 0.22, TIER1_Y, 'caroler', i % 4 === 1 ? mats.red : mats.navy);
    }
    for (let i = 0; i < 4; i++) {
      figure(this.rotor, (i * Math.PI) / 2 + Math.PI / 4, TIER2_R - 0.25, TIER2_Y, 'angel', mats.white);
      figure(this.rotor, (i * Math.PI) / 2, TIER2_R - 0.3, TIER2_Y, 'tree', mats.green);
    }

    // 羽根車: 8 枚の傾いた羽根。ろうそくの真上まで届き、上昇気流を受けて回る
    const blade = g(new BoxGeometry(WHEEL_R - 0.35, 0.01, 0.2));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      const pivotObj = new Group();
      pivotObj.rotation.y = -a;
      pivotObj.position.y = WHEEL_Y;
      const b = new Mesh(blade, mats.lightWood);
      b.position.x = (WHEEL_R + 0.35) / 2;
      b.rotation.x = 0.75; // 羽根の傾き (上昇気流を回転に変える)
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

  update(t: number, ambientTime: number): void {
    this.rotor.rotation.y = -discAngle(t);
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
