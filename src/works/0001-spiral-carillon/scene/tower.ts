import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lastIndexAtOrBefore, type NoteEvent } from '../../../core/timeline/types';
import { ringLevel } from '../instrument';
import {
  ANGLE0,
  BAR_OUTER_R,
  BAR_THICKNESS,
  EMITTER,
  HIGH_MIDI,
  LOW_MIDI,
  RAIL_R,
  STEP_ANGLE,
  TOWER_TOP,
  barAngle,
  barLength,
  barWidth,
  barY,
} from '../layout';
import { barColor, glowColor, type Materials } from './materials';

export const POST_R = 1.34;
export const POST_COUNT = 4;
export const CROWN_Y = TOWER_TOP + 0.3;
export const PLINTH_TOP = 0.3;
export const KEY_ANGLE = 0.28;

interface BarView {
  midi: number;
  mesh: Mesh;
  material: MeshStandardMaterial;
  notes: NoteEvent[];
  times: number[];
}

/**
 * 塔の静的な構造 (台座、柱、レール、冠、ランタン、巻き鍵) と、
 * 打たれて光り震えるバーを持つ。
 */
export class Tower {
  readonly group = new Group();
  readonly lanternMaterial: MeshStandardMaterial;
  readonly key = new Group();
  private readonly bars: BarView[] = [];
  private readonly geometries: BufferGeometry[] = [];

  constructor(
    private readonly mats: Materials,
    notes: readonly NoteEvent[],
  ) {
    this.buildPlinth();
    this.buildFrame();
    this.buildBars(notes);
    this.lanternMaterial = this.buildLantern();
    this.buildKey();
  }

  private add<T extends BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private buildPlinth(): void {
    const { wood, brass, darkBrass } = this.mats;
    const plinth = new Mesh(this.add(new CylinderGeometry(1.55, 1.68, PLINTH_TOP, 96)), wood);
    plinth.position.y = PLINTH_TOP / 2;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.group.add(plinth);
    const trim = new Mesh(this.add(new TorusGeometry(1.555, 0.018, 8, 128)), brass);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = PLINTH_TOP;
    this.group.add(trim);
    const trim2 = new Mesh(this.add(new TorusGeometry(1.67, 0.012, 8, 128)), darkBrass);
    trim2.rotation.x = Math.PI / 2;
    trim2.position.y = 0.02;
    this.group.add(trim2);

    // 中央の受け皿: 退場したビー玉が帰ってくる場所
    const profile = [
      new Vector2(0, PLINTH_TOP + 0.005),
      new Vector2(0.18, PLINTH_TOP + 0.015),
      new Vector2(0.32, PLINTH_TOP + 0.05),
      new Vector2(0.4, PLINTH_TOP + 0.1),
      new Vector2(0.43, PLINTH_TOP + 0.1),
      new Vector2(0.44, PLINTH_TOP),
    ];
    const bowl = new Mesh(this.add(new LatheGeometry(profile, 64)), brass);
    bowl.receiveShadow = true;
    this.group.add(bowl);
  }

  private buildFrame(): void {
    const { brass, darkBrass } = this.mats;
    // 外周の螺旋レール: すべてのバーの外端を支える
    const pts: Vector3[] = [];
    for (let m = LOW_MIDI - 1; m <= HIGH_MIDI + 1; m += 0.1) {
      const a = barAngle(m);
      pts.push(new Vector3(Math.cos(a) * RAIL_R, barY(m) - BAR_THICKNESS / 2 - 0.025, Math.sin(a) * RAIL_R));
    }
    const rail = new Mesh(this.add(new TubeGeometry(new CatmullRomCurve3(pts), 900, 0.026, 8, false)), brass);
    rail.castShadow = true;
    this.group.add(rail);

    const postGeo = this.add(new CylinderGeometry(0.016, 0.02, CROWN_Y - PLINTH_TOP, 12));
    const bracketGeo = this.add(new CylinderGeometry(0.012, 0.012, POST_R - RAIL_R, 6));
    for (let i = 0; i < POST_COUNT; i++) {
      const a = ANGLE0 + (i / POST_COUNT) * Math.PI * 2 + STEP_ANGLE * 1.5;
      const post = new Mesh(postGeo, darkBrass);
      post.position.set(Math.cos(a) * POST_R, (CROWN_Y + PLINTH_TOP) / 2, Math.sin(a) * POST_R);
      post.castShadow = true;
      this.group.add(post);
      // レールが柱の前を通る高さに小さな腕木を付ける
      const semis = ((((a - ANGLE0) / STEP_ANGLE) % 12) + 12) % 12;
      for (let m = LOW_MIDI - 1 + semis; m <= HIGH_MIDI + 1; m += 12) {
        const y = barY(m) - BAR_THICKNESS / 2 - 0.025;
        const b = new Mesh(bracketGeo, darkBrass);
        const r = (POST_R + RAIL_R) / 2;
        b.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        b.rotation.set(0, -a, Math.PI / 2);
        this.group.add(b);
      }
    }
    const ring = new Mesh(this.add(new TorusGeometry(POST_R, 0.03, 10, 128)), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = CROWN_Y;
    this.group.add(ring);
    const ringLow = new Mesh(this.add(new TorusGeometry(POST_R, 0.022, 8, 128)), brass);
    ringLow.rotation.x = Math.PI / 2;
    ringLow.position.y = PLINTH_TOP + 0.04;
    this.group.add(ringLow);

    // 冠のアーチ: 輪からランタンへ
    for (let i = 0; i < 4; i++) {
      const a = ANGLE0 + (i / 4) * Math.PI * 2 + STEP_ANGLE / 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const curve = new CatmullRomCurve3([
        new Vector3(c * POST_R, CROWN_Y, s * POST_R),
        new Vector3(c * 1.05, CROWN_Y + 0.42, s * 1.05),
        new Vector3(c * 0.5, EMITTER.y + 0.42, s * 0.5),
        new Vector3(c * 0.06, EMITTER.y + 0.36, s * 0.06),
      ]);
      const arch = new Mesh(this.add(new TubeGeometry(curve, 48, 0.02, 8, false)), brass);
      arch.castShadow = true;
      this.group.add(arch);
    }
  }

  private buildBars(notes: readonly NoteEvent[]): void {
    const byMidi = new Map<number, NoteEvent[]>();
    for (const n of notes) {
      const list = byMidi.get(n.midi) ?? [];
      list.push(n);
      byMidi.set(n.midi, list);
    }
    const capGeo = this.add(new CylinderGeometry(0.018, 0.018, 0.02, 10));
    for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
      const len = barLength(midi);
      const geo = this.add(new RoundedBoxGeometry(len, BAR_THICKNESS, barWidth(midi), 2, 0.012));
      const glow = glowColor(midi);
      const material = new MeshStandardMaterial({
        color: barColor(midi),
        metalness: 0.92,
        roughness: 0.26,
        emissive: glow,
        emissiveIntensity: 0,
      });
      const mesh = new Mesh(geo, material);
      const a = barAngle(midi);
      const r = BAR_OUTER_R - len / 2;
      mesh.position.set(Math.cos(a) * r, barY(midi), Math.sin(a) * r);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = -a;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // 外端の留め具
      const cap = new Mesh(capGeo, this.mats.darkBrass);
      cap.position.set(len / 2 - 0.05, BAR_THICKNESS / 2 + 0.008, 0);
      mesh.add(cap);
      this.group.add(mesh);
      const list = (byMidi.get(midi) ?? []).sort((x, y) => x.time - y.time);
      this.bars.push({ midi, mesh, material, notes: list, times: list.map((n) => n.time) });
    }
  }

  private buildLantern(): MeshStandardMaterial {
    const { brass, darkBrass } = this.mats;
    const material = new MeshStandardMaterial({
      color: 0xfff1d6,
      emissive: new Color(0xffc477),
      emissiveIntensity: 0.6,
      roughness: 0.2,
      metalness: 0,
      transparent: true,
      opacity: 0.92,
    });
    const globe = new Mesh(this.add(new SphereGeometry(0.17, 32, 24)), material);
    globe.position.set(EMITTER.x, EMITTER.y + 0.14, EMITTER.z);
    this.group.add(globe);
    const cap = new Mesh(this.add(new CylinderGeometry(0.09, 0.15, 0.1, 24)), brass);
    cap.position.set(0, EMITTER.y + 0.33, 0);
    this.group.add(cap);
    const finial = new Mesh(this.add(new SphereGeometry(0.035, 12, 8)), brass);
    finial.position.set(0, EMITTER.y + 0.42, 0);
    this.group.add(finial);
    const collar = new Mesh(this.add(new TorusGeometry(0.09, 0.022, 10, 32)), darkBrass);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, EMITTER.y - 0.02, 0);
    this.group.add(collar);
    return material;
  }

  private buildKey(): void {
    const { brass } = this.mats;
    // 台座の側面に挿した巻き鍵。開始時にこれが回る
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
    this.key.position.set(Math.cos(KEY_ANGLE) * 1.6, PLINTH_TOP * 0.5, Math.sin(KEY_ANGLE) * 1.6);
    this.key.rotation.order = 'YXZ';
    this.key.rotation.y = -KEY_ANGLE;
    this.group.add(this.key);
  }

  /** 巻き鍵の回転 (rad) */
  setKeyTurn(angle: number): void {
    this.key.rotation.x = angle;
  }

  /** 音楽時刻 t に合わせてバーを光らせ、震わせる */
  update(t: number, glowScale: number): void {
    for (const bar of this.bars) {
      const i = lastIndexAtOrBefore(bar.times, t);
      if (i < 0) {
        bar.material.emissiveIntensity = 0;
        bar.mesh.rotation.x = 0;
        continue;
      }
      const note = bar.notes[i];
      let level = ringLevel(note, t);
      // 直前の音の残り (速い連打の際になめらかにつなぐ)
      if (i > 0) level = Math.max(level, ringLevel(bar.notes[i - 1], t) * 0.6);
      const age = t - note.time;
      const flash = Math.exp(-age / 0.06) * note.velocity;
      bar.material.emissiveIntensity = (level * 2.2 + flash * 2.5) * glowScale;
      // 打撃直後のねじれ振動 (見える程度の低い周波数で表現)
      bar.mesh.rotation.x = Math.sin(age * 2 * Math.PI * 7) * Math.exp(-age * 5) * 0.07 * note.velocity;
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const b of this.bars) b.material.dispose();
    this.lanternMaterial.dispose();
  }
}

