import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { lastIndexAtOrBefore, type NoteEvent } from '../../../core/timeline/types';
import { ringLevel } from '../instrument';
import {
  ANGLE0,
  BAR_END_R,
  BAR_L0,
  BAR_THICKNESS,
  BAR_WIDTH,
  CASING_R,
  GUTTER_INNER_R,
  CROWN_Y,
  GRAVITY,
  HIGH_MIDI,
  LOW_MIDI,
  NODE_RATIO,
  PLINTH_TOP,
  STEP_ANGLE,
  ballRadius,
  barAngle,
  barCenterR,
  barLength,
  barY,
  dropLineR,
  gatePoint,
  nodeRadii,
} from '../layout';
import { barColor, glowColor, type Materials } from './materials';

/** 巻き鍵は最高音と最低音の間の隙間の方角に置く */
export const KEY_ANGLE = ANGLE0 - STEP_ANGLE * 1.5;
/** 管の中で見える待機中の鉄球の数 */
const STACK = 3;

interface BarView {
  midi: number;
  material: MeshStandardMaterial;
  bend: { value: number };
  notes: NoteEvent[];
  times: number[];
  /** 見た目の振動数 (実際の振動を目に見える速さまで下げたもの。長いバーほど遅い) */
  visHz: number;
}

interface TubeView {
  midi: number;
  hinge: Group;
  releases: number[];
  radius: number;
}

/**
 * 塔の構造: 台座と樋、節を支える 2 本の螺旋レール、バー、給球管と爪、ガラスケース、巻き鍵。
 */
export class Tower {
  readonly group = new Group();
  readonly key = new Group();
  private readonly bars: BarView[] = [];
  private readonly tubes: TubeView[] = [];
  private readonly stack: InstancedMesh;
  private readonly geometries: BufferGeometry[] = [];
  private readonly ownMaterials: MeshStandardMaterial[] = [];
  private readonly m = new Matrix4();

  constructor(
    private readonly mats: Materials,
    notes: readonly NoteEvent[],
    releasesByMidi: Map<number, number[]>,
  ) {
    this.buildPlinth();
    this.buildRails();
    this.buildBars(notes);
    this.stack = this.buildTubes(releasesByMidi);
    this.buildCasing();
    this.buildKey();
  }

  private add<T extends BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private buildPlinth(): void {
    const { wood, brass, darkBrass } = this.mats;
    const plinth = new Mesh(this.add(new CylinderGeometry(1.66, 1.78, PLINTH_TOP, 96)), wood);
    plinth.position.y = PLINTH_TOP / 2;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.group.add(plinth);
    const top = new Mesh(this.add(new TorusGeometry(1.665, 0.018, 8, 128)), brass);
    top.rotation.x = Math.PI / 2;
    top.position.y = PLINTH_TOP;
    this.group.add(top);
    const foot = new Mesh(this.add(new TorusGeometry(1.77, 0.012, 8, 128)), darkBrass);
    foot.rotation.x = Math.PI / 2;
    foot.position.y = 0.02;
    this.group.add(foot);
    // 樋: 鉄球を受け止め、排出口から中央のリフトへ戻す浅い溝
    const inner = GUTTER_INNER_R;
    const gutter = new Mesh(this.add(new TorusGeometry((inner + CASING_R) / 2, (CASING_R - inner) / 2, 12, 128)), darkBrass);
    gutter.rotation.x = Math.PI / 2;
    gutter.scale.z = 0.22;
    gutter.position.y = PLINTH_TOP;
    gutter.receiveShadow = true;
    this.group.add(gutter);
  }

  private buildRails(): void {
    const { brass, darkBrass } = this.mats;
    // 振動の節を支える 2 本のレール。上へ行くほどバーが短くなり、内側のレールは外へ寄る
    for (const which of [0, 1] as const) {
      const pts: Vector3[] = [];
      for (let m = LOW_MIDI - 0.6; m <= HIGH_MIDI + 0.6; m += 0.1) {
        const a = barAngle(m);
        const r = nodeRadii(m)[which];
        pts.push(new Vector3(Math.cos(a) * r, barY(m) - BAR_THICKNESS / 2 - 0.022, Math.sin(a) * r));
      }
      const rail = new Mesh(this.add(new TubeGeometry(new CatmullRomCurve3(pts), 700, 0.016, 8, false)), brass);
      rail.castShadow = true;
      this.group.add(rail);
    }
    // レールを台座から支える柱。隣り合うバーの間の角度に立てるので、
    // 各鉄球が動く鉛直面 (自分のバーを含む面) とは決して交わらない
    const postGeo = this.add(new CylinderGeometry(0.011, 0.013, 1, 8));
    for (let m = LOW_MIDI + 3.5; m < HIGH_MIDI; m += 6) {
      const a = barAngle(m);
      for (const r of nodeRadii(m)) {
        const top = barY(m) - BAR_THICKNESS / 2 - 0.035;
        const post = new Mesh(postGeo, darkBrass);
        post.scale.y = top - PLINTH_TOP;
        post.position.set(Math.cos(a) * r, (top + PLINTH_TOP) / 2, Math.sin(a) * r);
        this.group.add(post);
      }
    }
  }

  private buildBars(notes: readonly NoteEvent[]): void {
    const byMidi = new Map<number, NoteEvent[]>();
    for (const n of notes) {
      const list = byMidi.get(n.midi) ?? [];
      list.push(n);
      byMidi.set(n.midi, list);
    }
    const feltGeo = this.add(new BoxGeometry(0.022, 0.012, BAR_WIDTH * 1.15));
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const len = barLength(midi);
      // 断面は全音共通。音高を決めるのは長さだけ (f ∝ 1/L²)
      const geo = this.add(new BoxGeometry(len, BAR_THICKNESS, BAR_WIDTH, 24, 1, 1));
      const material = new MeshStandardMaterial({
        color: barColor(midi),
        metalness: 0.92,
        roughness: 0.26,
        emissive: glowColor(midi),
        emissiveIntensity: 0,
      });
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
      const a = barAngle(midi);
      const r = barCenterR(midi);
      mesh.position.set(Math.cos(a) * r, barY(midi), Math.sin(a) * r);
      mesh.rotation.y = -a;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // 節の上に敷いたフェルト (レールとの間)
      for (const k of [-1, 1]) {
        const felt = new Mesh(feltGeo, this.mats.felt);
        felt.position.set(k * len * (0.5 - NODE_RATIO), -BAR_THICKNESS / 2 - 0.006, 0);
        mesh.add(felt);
      }
      this.group.add(mesh);
      const list = (byMidi.get(midi) ?? []).sort((x, y) => x.time - y.time);
      this.bars.push({ midi, material, bend, notes: list, times: list.map((n) => n.time), visHz: 3.2 * (BAR_L0 / len) });
    }
  }

  private buildTubes(releasesByMidi: Map<number, number[]>): InstancedMesh {
    const { glass, brass, darkBrass } = this.mats;
    const collarGeo = this.add(new TorusGeometry(1, 0.2, 8, 20));
    const flapGeo = this.add(new BoxGeometry(1, 0.012, 1));
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const R = ballRadius(midi);
      const gate = gatePoint(midi);
      const bottom = gate.y - R - 0.008;
      const len = CROWN_Y - bottom;
      const a = barAngle(midi);
      const r = dropLineR(midi);
      const c = Math.cos(a);
      const s = Math.sin(a);
      // 給球管: 低い音ほど太い管と大きな球
      const tube = new Mesh(this.add(new CylinderGeometry(R + 0.012, R + 0.012, len, 16, 1, true)), glass);
      tube.position.set(c * r, bottom + len / 2, s * r);
      this.group.add(tube);
      const collar = new Mesh(collarGeo, darkBrass);
      collar.scale.setScalar(R + 0.014);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(c * r, bottom, s * r);
      this.group.add(collar);
      // 爪: 管の出口をふさぐ小さな板。内側の蝶番で下へ開く
      const hinge = new Group();
      const hr = r - R - 0.012;
      hinge.position.set(c * hr, bottom - 0.006, s * hr);
      hinge.rotation.order = 'YZX';
      hinge.rotation.y = -a;
      const flap = new Mesh(flapGeo, brass);
      flap.scale.set(2 * R + 0.024, 1, 2 * R + 0.02);
      flap.position.x = R + 0.012;
      hinge.add(flap);
      this.group.add(hinge);
      this.tubes.push({ midi, hinge, releases: releasesByMidi.get(midi) ?? [], radius: R });
    }
    // 冠の輪: 管の上端をつなぐ中空の輪 (リフトから運ばれた球をためておく)
    const crown = new Mesh(this.add(new TorusGeometry(BAR_END_R + 0.02, 0.055, 12, 160)), brass);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = CROWN_Y;
    crown.castShadow = true;
    this.group.add(crown);

    const stack = new InstancedMesh(this.add(new SphereGeometry(1, 16, 12)), this.mats.steel, this.tubes.length * STACK);
    this.group.add(stack);
    return stack;
  }

  private buildCasing(): void {
    const { brass, darkBrass, casing: glass } = this.mats;
    const h = CROWN_Y + 0.2 - PLINTH_TOP;
    const casing = new Mesh(this.add(new CylinderGeometry(CASING_R, CASING_R, h, 96, 1, true)), glass);
    casing.position.y = PLINTH_TOP + h / 2;
    casing.renderOrder = 2;
    this.group.add(casing);
    for (const y of [PLINTH_TOP + 0.02, CROWN_Y + 0.2]) {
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

  /** 音楽時刻 t に合わせて、バーの光と振動、爪の開閉、管の中の球を更新する */
  update(t: number, glowScale: number): void {
    for (const bar of this.bars) {
      const i = lastIndexAtOrBefore(bar.times, t);
      if (i < 0) {
        bar.material.emissiveIntensity = 0;
        bar.bend.value = 0;
        continue;
      }
      const note = bar.notes[i];
      let level = ringLevel(note, t);
      if (i > 0) level = Math.max(level, ringLevel(bar.notes[i - 1], t) * 0.6);
      const age = t - note.time;
      const flash = Math.exp(-age / 0.06) * note.velocity;
      bar.material.emissiveIntensity = (level * 2.2 + flash * 2.5) * glowScale;
      // 打たれた瞬間に外端が押し下げられ、その後は響きに合わせて震える (長いバーほど大きく、遅い)
      const amp = 0.02 * (barLength(bar.midi) / BAR_L0) * Math.max(level, flash);
      bar.bend.value = amp * Math.cos(2 * Math.PI * bar.visHz * age);
    }

    let k = 0;
    for (const tube of this.tubes) {
      const R = tube.radius;
      const gate = gatePoint(tube.midi);
      const i = lastIndexAtOrBefore(tube.releases, t);
      const since = i >= 0 ? t - tube.releases[i] : Infinity;
      // 爪: 放出の瞬間に開き、球が通り抜けたら閉じる
      const open = since < 0.16 ? Math.sin((Math.PI * since) / 0.16) : 0;
      tube.hinge.rotation.z = -open * 1.3;
      // 管の中の球: 一番下が放されると、残りの球が自由落下で 1 個分下がる
      const wait = 0.07;
      const settle = Math.sqrt((4 * R) / GRAVITY);
      let lift = 0;
      if (since < wait) lift = 2 * R;
      else if (since < wait + settle) lift = 2 * R - 0.5 * GRAVITY * (since - wait) ** 2;
      for (let s = 0; s < STACK; s++) {
        const y = gate.y + s * 2 * R + Math.max(0, lift);
        this.m.makeScale(R, R, R).setPosition(gate.x, y, gate.z);
        this.stack.setMatrixAt(k++, this.m);
      }
    }
    this.stack.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.ownMaterials) m.dispose();
    this.stack.dispose();
  }
}
