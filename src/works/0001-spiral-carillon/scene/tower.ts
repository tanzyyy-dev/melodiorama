import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { lastIndexAtOrBefore, type NoteEvent } from '../../../core/timeline/types';
import { FLAP_LEAD } from '../choreography';
import { ringLevel } from '../instrument';
import {
  ANGLE0,
  BALL_R,
  BAR_L0,
  BAR_THICKNESS,
  BAR_WIDTH,
  CASING_R,
  COLUMN_R,
  HIGH_MIDI,
  HOLE_R,
  HUB_R,
  LIFT_BOTTOM_Y,
  LIFT_TOP_Y,
  LOW_MIDI,
  NODE_RATIO,
  OVERFLOW_ANGLE,
  PLINTH_TOP,
  RING_DS_DU,
  RING_STEPS,
  STEP_ANGLE,
  TUBE_R,
  barAngle,
  barCenterR,
  barLength,
  barY,
  floorY,
  gatePoint,
  nodeRadii,
  polar,
  ringAngle,
  ringU,
  ringY,
} from '../layout';
import { barColor, type Materials } from './materials';

/** 巻き鍵は最高音と最低音の間の隙間の方角に置く */
export const KEY_ANGLE = ANGLE0 - STEP_ANGLE * 1.5;
/** 腕木の高さ (バーの下面から) */
const ARM_DROP = 0.047;
const ARM_RADIUS = 0.009;
/** 輪の口の長さ (u 単位) */
const MOUTH_U = (2 * BALL_R + 0.02) / RING_DS_DU;
const PLINTH_R = 1.66;

/** 各バーを支える腕木の中心の高さ */
export function armY(midi: number): number {
  return barY(midi) - BAR_THICKNESS / 2 - ARM_DROP + ARM_RADIUS;
}
export const ARM_R = ARM_RADIUS;

interface BarView {
  midi: number;
  bend: { value: number };
  notes: NoteEvent[];
  times: number[];
  /** 見た目の振動数 (実際の振動を目に見える速さまで下げたもの。長いバーほど遅い) */
  visHz: number;
}

interface Flap {
  hinge: Group;
  times: number[];
  /** 開いている時間 [開始の何秒前, 何秒後] */
  before: number;
  after: number;
}

/** 輪 (ゆるい螺旋) に沿った帯 */
function ribbon(u0: number, u1: number, dr: number, dy: number, width: number): BufferGeometry {
  const n = Math.max(2, Math.ceil((u1 - u0) * 6));
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    const a = ringAngle(u);
    const y = ringY(u) + dy;
    for (const w of [-width / 2, width / 2]) {
      const r = TUBE_R + dr + w;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 装置の構造:
 * 台座 (フェルトの漏斗と中央の溜めの穴)、各バーを中央の柱から支える腕木、バー、
 * 管と出口の爪、分配の輪と口の蓋、溢れ管、ガラスケース、巻き鍵。
 */
export class Tower {
  readonly group = new Group();
  readonly key = new Group();
  private readonly bars: BarView[] = [];
  private readonly flaps: Flap[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly ownMaterials: MeshStandardMaterial[] = [];

  constructor(
    private readonly mats: Materials,
    notes: readonly NoteEvent[],
    releasesByMidi: Map<number, number[]>,
    refillsByMidi: Map<number, number[]>,
  ) {
    this.buildPlinth();
    this.buildBars(notes);
    this.buildTubes(releasesByMidi);
    this.buildRing(refillsByMidi);
    this.buildCasing();
    this.buildKey();
  }

  private add<T extends BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private buildPlinth(): void {
    const { wood, brass, darkBrass, funnel, pit } = this.mats;
    const side = new Mesh(this.add(new CylinderGeometry(PLINTH_R, 1.78, PLINTH_TOP, 96, 1, true)), wood);
    side.position.y = PLINTH_TOP / 2;
    side.castShadow = true;
    side.receiveShadow = true;
    this.group.add(side);
    const top = new Mesh(this.add(new RingGeometry(CASING_R, PLINTH_R, 96, 1)), wood);
    top.rotation.x = -Math.PI / 2;
    top.position.y = PLINTH_TOP;
    top.receiveShadow = true;
    this.group.add(top);
    const lip = new Mesh(this.add(new TorusGeometry(PLINTH_R, 0.018, 8, 128)), brass);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = PLINTH_TOP;
    this.group.add(lip);
    const foot = new Mesh(this.add(new TorusGeometry(1.77, 0.012, 8, 128)), darkBrass);
    foot.rotation.x = Math.PI / 2;
    foot.position.y = 0.02;
    this.group.add(foot);
    // フェルト張りの漏斗: 外縁から中央の穴へ、ゆるく下る
    const cone = new Mesh(
      this.add(new LatheGeometry([new Vector2(HOLE_R, floorY(HOLE_R)), new Vector2(CASING_R, PLINTH_TOP)], 128)),
      funnel,
    );
    cone.receiveShadow = true;
    this.group.add(cone);
    // 溜めの穴: 縁の真鍮の輪と、暗い内側
    const rim = new Mesh(this.add(new TorusGeometry(HOLE_R, 0.012, 8, 96)), brass);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = floorY(HOLE_R);
    this.group.add(rim);
    const depth = 0.4;
    const well = new Mesh(this.add(new CylinderGeometry(HOLE_R, HOLE_R, depth, 64, 1, true)), pit);
    well.position.y = floorY(HOLE_R) - depth / 2;
    this.group.add(well);
    const bottom = new Mesh(this.add(new RingGeometry(HUB_R, HOLE_R, 64, 1)), pit);
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = floorY(HOLE_R) - depth;
    this.group.add(bottom);
    // リフトの台 (この中でコイルが溜めの球をすくう)
    const hubTop = LIFT_BOTTOM_Y - BALL_R - 0.015;
    const hubH = hubTop - (floorY(HOLE_R) - depth);
    const hub = new Mesh(this.add(new CylinderGeometry(HUB_R, HUB_R, hubH, 48)), darkBrass);
    hub.position.y = hubTop - hubH / 2;
    hub.castShadow = true;
    this.group.add(hub);
    const hubRing = new Mesh(this.add(new TorusGeometry(HUB_R, 0.014, 8, 48)), brass);
    hubRing.rotation.x = Math.PI / 2;
    hubRing.position.y = hubTop;
    this.group.add(hubRing);
  }

  private buildBars(notes: readonly NoteEvent[]): void {
    const byMidi = new Map<number, NoteEvent[]>();
    for (const n of notes) {
      const list = byMidi.get(n.midi) ?? [];
      list.push(n);
      byMidi.set(n.midi, list);
    }
    const feltGeo = this.add(new BoxGeometry(0.022, 0.012, BAR_WIDTH * 1.15));
    const saddleGeo = this.add(new BoxGeometry(0.03, 0.02, BAR_WIDTH * 1.1));
    const collarGeo = this.add(new CylinderGeometry(0.02, 0.02, 0.05, 12));
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const len = barLength(midi);
      const a = barAngle(midi);
      // 断面は全音共通。音高を決めるのは長さだけ (f ∝ 1/L²)
      const geo = this.add(new BoxGeometry(len, BAR_THICKNESS, BAR_WIDTH, 24, 1, 1));
      const material = new MeshStandardMaterial({ color: barColor(midi), metalness: 0.92, roughness: 0.26 });
      // 曲げ振動 (自由-自由の 1 次モード): 両端と中央が逆向きに動き、節の付近は動かない
      const bend = { value: 0 };
      const lenU = { value: len };
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uBend = bend;
        shader.uniforms.uLen = lenU;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uBend;\nuniform float uLen;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += uBend * cos(6.2831853 * position.x / uLen);');
      };
      material.customProgramCacheKey = () => 'melodiorama-bending-bar';
      this.ownMaterials.push(material);
      const mesh = new Mesh(geo, material);
      const r = barCenterR(midi);
      mesh.position.set(Math.cos(a) * r, barY(midi), Math.sin(a) * r);
      mesh.rotation.y = -a;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // 節の上に敷いたフェルト (受け台との間)
      for (const k of [-1, 1]) {
        const felt = new Mesh(feltGeo, this.mats.felt);
        felt.position.set(k * len * (0.5 - NODE_RATIO), -BAR_THICKNESS / 2 - 0.006, 0);
        mesh.add(felt);
      }
      this.group.add(mesh);

      // 腕木: 中央の柱から、このバーの真下 (同じ鉛直面) を外側の節まで伸びる
      const [rIn, rOut] = nodeRadii(midi);
      const y = armY(midi);
      const armLen = rOut - COLUMN_R;
      const arm = new Mesh(this.add(new CylinderGeometry(ARM_RADIUS, ARM_RADIUS, armLen, 8)), this.mats.darkBrass);
      arm.rotation.order = 'YZX';
      arm.rotation.y = -a;
      arm.rotation.z = Math.PI / 2;
      const rm = (rOut + COLUMN_R) / 2;
      arm.position.set(Math.cos(a) * rm, y, Math.sin(a) * rm);
      arm.castShadow = true;
      this.group.add(arm);
      for (const rn of [rIn, rOut]) {
        const saddle = new Mesh(saddleGeo, this.mats.brass);
        saddle.rotation.y = -a;
        saddle.position.set(Math.cos(a) * rn, barY(midi) - BAR_THICKNESS / 2 - 0.012 - 0.01, Math.sin(a) * rn);
        this.group.add(saddle);
      }
      const collar = new Mesh(collarGeo, this.mats.brass);
      collar.position.set(Math.cos(a) * (COLUMN_R + 0.005), y, Math.sin(a) * (COLUMN_R + 0.005));
      this.group.add(collar);

      const list = (byMidi.get(midi) ?? []).sort((x, y2) => x.time - y2.time);
      this.bars.push({ midi, bend, notes: list, times: list.map((n) => n.time), visHz: 3.2 * (BAR_L0 / len) });
    }
  }

  private buildTubes(releasesByMidi: Map<number, number[]>): void {
    const { glass, brass, darkBrass } = this.mats;
    const collarGeo = this.add(new TorusGeometry(BALL_R + 0.014, 0.01, 8, 20));
    const flapGeo = this.add(new BoxGeometry(2 * BALL_R + 0.024, 0.012, 2 * BALL_R + 0.02));
    const tubeR = BALL_R + 0.012;
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const gate = gatePoint(midi);
      const bottom = gate.y - BALL_R - 0.008;
      const top = ringY(ringU(midi)) - BALL_R;
      const len = top - bottom;
      const a = barAngle(midi);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const tube = new Mesh(this.add(new CylinderGeometry(tubeR, tubeR, len, 16, 1, true)), glass);
      tube.position.set(c * TUBE_R, bottom + len / 2, s * TUBE_R);
      this.group.add(tube);
      const collar = new Mesh(collarGeo, darkBrass);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(c * TUBE_R, bottom, s * TUBE_R);
      this.group.add(collar);
      // 出口の爪: 管の出口をふさぐ小さな板。内側の蝶番で下へ開く
      const hinge = new Group();
      const hr = TUBE_R - tubeR;
      hinge.position.set(c * hr, bottom - 0.006, s * hr);
      hinge.rotation.order = 'YZX';
      hinge.rotation.y = -a;
      const flap = new Mesh(flapGeo, brass);
      flap.position.x = tubeR;
      hinge.add(flap);
      this.group.add(hinge);
      this.flaps.push({ hinge, times: releasesByMidi.get(midi) ?? [], before: 0, after: 0.12 });
    }
  }

  private buildRing(refillsByMidi: Map<number, number[]>): void {
    const { brass, darkBrass, glass } = this.mats;
    // 床板: 管の口の部分だけ切り欠き、そこを蓋でふさぐ
    const mouths = [];
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) mouths.push(ringU(midi));
    let u = 0;
    for (const m of mouths) {
      const g = this.add(ribbon(u, m - MOUTH_U / 2, 0, -BALL_R - 0.004, 2 * BALL_R + 0.02));
      this.group.add(new Mesh(g, brass));
      u = m + MOUTH_U / 2;
    }
    this.group.add(new Mesh(this.add(ribbon(u, RING_STEPS - MOUTH_U / 2, 0, -BALL_R - 0.004, 2 * BALL_R + 0.02)), brass));
    // 両側の手すり
    for (const side of [-1, 1]) {
      const pts: Vector3[] = [];
      for (let k = 0; k <= RING_STEPS * 4; k++) {
        const uu = k / 4;
        const a = ringAngle(uu);
        const r = TUBE_R + side * (BALL_R + 0.012);
        pts.push(new Vector3(Math.cos(a) * r, ringY(uu) - BALL_R * 0.35, Math.sin(a) * r));
      }
      const rail = new Mesh(this.add(new TubeGeometry(new CatmullRomCurve3(pts), RING_STEPS * 8, 0.008, 6, false)), brass);
      rail.castShadow = true;
      this.group.add(rail);
    }
    // 口の蓋: 弾倉に空きがあるとき、球が来る直前に下へ開いて管へ導く
    const lidGeo = this.add(new BoxGeometry(1, 0.008, 2 * BALL_R + 0.016));
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const m = ringU(midi);
      const u0 = m - MOUTH_U / 2;
      const a = ringAngle(u0);
      const hinge = new Group();
      const p = polar(a, TUBE_R, ringY(u0) - BALL_R - 0.004);
      hinge.position.set(p.x, p.y, p.z);
      hinge.rotation.order = 'YZX';
      hinge.rotation.y = -a - Math.PI / 2;
      const lid = new Mesh(lidGeo, darkBrass);
      lid.scale.x = MOUTH_U * RING_DS_DU;
      lid.position.x = (MOUTH_U * RING_DS_DU) / 2;
      hinge.add(lid);
      this.group.add(hinge);
      this.flaps.push({ hinge, times: refillsByMidi.get(midi) ?? [], before: FLAP_LEAD, after: 0.08 });
    }
    // 輪を吊る支柱 (ガラスケースの縁から)
    const hangerGeo = this.add(new CylinderGeometry(0.006, 0.006, 1, 6));
    for (let i = 0; i < 8; i++) {
      const uu = 2.5 + i * 6;
      const a = ringAngle(uu);
      const r0 = TUBE_R + BALL_R + 0.012;
      const p0 = new Vector3(Math.cos(a) * r0, ringY(uu) - BALL_R * 0.35, Math.sin(a) * r0);
      const p1 = new Vector3(Math.cos(a) * CASING_R, this.casingTop(), Math.sin(a) * CASING_R);
      const hanger = new Mesh(hangerGeo, darkBrass);
      hanger.scale.y = p0.distanceTo(p1);
      hanger.position.copy(p0).add(p1).multiplyScalar(0.5);
      hanger.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      this.group.add(hanger);
    }
    // 溢れ管: 輪の終点から漏斗まで。下端のひじ管が球を中心へ送り出す
    const yTop = ringY(RING_STEPS) - BALL_R;
    const yBot = floorY(TUBE_R) + 2 * BALL_R + 0.02;
    const tubeR = BALL_R + 0.012;
    const pipe = new Mesh(this.add(new CylinderGeometry(tubeR, tubeR, yTop - yBot, 16, 1, true)), glass);
    pipe.position.set(Math.cos(OVERFLOW_ANGLE) * TUBE_R, (yTop + yBot) / 2, Math.sin(OVERFLOW_ANGLE) * TUBE_R);
    this.group.add(pipe);
    const elbow = new Mesh(this.add(new TorusGeometry(tubeR + 0.01, 0.012, 8, 20)), brass);
    elbow.rotation.x = Math.PI / 2;
    elbow.position.set(pipe.position.x, yBot, pipe.position.z);
    this.group.add(elbow);
  }

  private casingTop(): number {
    return ringY(0) + 0.3;
  }

  private buildCasing(): void {
    const { brass, darkBrass, casing: glass } = this.mats;
    const top = this.casingTop();
    const h = top - PLINTH_TOP;
    const casing = new Mesh(this.add(new CylinderGeometry(CASING_R, CASING_R, h, 96, 1, true)), glass);
    casing.position.y = PLINTH_TOP + h / 2;
    casing.renderOrder = 2;
    this.group.add(casing);
    for (const y of [PLINTH_TOP + 0.02, top]) {
      const ring = new Mesh(this.add(new TorusGeometry(CASING_R + 0.01, 0.022, 8, 160)), brass);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      this.group.add(ring);
    }
    // ガラスの外側の細い骨
    const ribGeo = this.add(new CylinderGeometry(0.01, 0.01, h, 6));
    for (let i = 0; i < 6; i++) {
      const a = ANGLE0 + STEP_ANGLE * (0.5 + i * 8);
      const rib = new Mesh(ribGeo, darkBrass);
      rib.position.set(Math.cos(a) * (CASING_R + 0.016), PLINTH_TOP + h / 2, Math.sin(a) * (CASING_R + 0.016));
      this.group.add(rib);
    }
    // 上端の梁: ケースの縁から中央の柱の頂上へ (柱と輪を吊る)
    const beamGeo = this.add(new CylinderGeometry(0.012, 0.012, 1, 8));
    const beamY = LIFT_TOP_Y + 0.16;
    for (let i = 0; i < 3; i++) {
      const a = ringAngle(RING_STEPS / 2) + (i * Math.PI * 2) / 3;
      const p0 = new Vector3(Math.cos(a) * CASING_R, top, Math.sin(a) * CASING_R);
      const p1 = new Vector3(Math.cos(a) * (COLUMN_R + 0.02), beamY, Math.sin(a) * (COLUMN_R + 0.02));
      const beam = new Mesh(beamGeo, darkBrass);
      beam.scale.y = p0.distanceTo(p1);
      beam.position.copy(p0).add(p1).multiplyScalar(0.5);
      beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      this.group.add(beam);
    }
  }

  private buildKey(): void {
    const { brass } = this.mats;
    const shaft = new Mesh(this.add(new CylinderGeometry(0.03, 0.03, 0.34, 12)), brass);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.17;
    this.key.add(shaft);
    const wingGeo = this.add(new TorusGeometry(0.1, 0.028, 10, 32));
    for (const side of [-1, 1]) {
      const wing = new Mesh(wingGeo, brass);
      wing.rotation.y = Math.PI / 2;
      wing.scale.set(1, 1, 0.55);
      wing.position.set(0.37, side * 0.115, 0);
      this.key.add(wing);
    }
    const hub = new Mesh(this.add(new SphereGeometry(0.05, 16, 12)), brass);
    hub.position.x = 0.36;
    this.key.add(hub);
    this.key.position.set(Math.cos(KEY_ANGLE) * 1.7, PLINTH_TOP * 0.5, Math.sin(KEY_ANGLE) * 1.7);
    this.key.rotation.order = 'YXZ';
    this.key.rotation.y = -KEY_ANGLE;
    this.group.add(this.key);
  }

  setKeyTurn(angle: number): void {
    this.key.rotation.x = angle;
  }

  /** 音楽時刻 t に合わせて、バーの振動と、爪・蓋の開閉を更新する */
  update(t: number): void {
    for (const bar of this.bars) {
      const i = lastIndexAtOrBefore(bar.times, t);
      if (i < 0) {
        bar.bend.value = 0;
        continue;
      }
      const note = bar.notes[i];
      let level = ringLevel(note, t);
      if (i > 0) level = Math.max(level, ringLevel(bar.notes[i - 1], t) * 0.6);
      const age = t - note.time;
      const hit = Math.exp(-age / 0.06) * note.velocity;
      // 打たれた瞬間に外端が押し下げられ、その後は響きに合わせて震える (長いバーほど大きく、遅い)
      const amp = 0.02 * (barLength(bar.midi) / BAR_L0) * Math.max(level, hit);
      bar.bend.value = amp * Math.cos(2 * Math.PI * bar.visHz * age);
    }
    for (const f of this.flaps) {
      // 開く時刻の少し前から、少し後まで
      const i = lastIndexAtOrBefore(f.times, t + f.before);
      let open = 0;
      if (i >= 0) {
        const span = f.before + f.after;
        const since = t - (f.times[i] - f.before);
        if (since < span) open = Math.sin((Math.PI * since) / span);
      }
      f.hinge.rotation.z = -open * 1.3;
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.ownMaterials) m.dispose();
  }
}
