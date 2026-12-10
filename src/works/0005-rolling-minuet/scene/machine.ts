import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { Choreography } from '../choreography';
import { BOWL_R, BOWL_Y0, HOLE_R, LIFT_R, bowlY, type Layout } from '../layout';
import { CROWN_Y, PILLAR_ANGLES, PILLAR_R, type Bar, type Parts } from '../parts';
import { mergeSimple, tubeAlong } from './geometry';
import type { Materials } from './materials';

interface BarState {
  bar: Bar;
  /** この音板が打たれる時刻と強さ */
  times: number[];
  amps: number[];
}

/**
 * 装置の動かない部分: 旋律の音板と台、レール・ガラス管、弾倉、低音のバーと落下管、漏斗、骨組み、分配レール。
 * 音板とバーは打たれた瞬間にわずかに沈む (フェルトの上で弾む) だけで、ほかは静止している。
 */
export class Machine {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly bars: BarState[] = [];
  private readonly melodyBars: InstancedMesh;
  private readonly bassBars: InstancedMesh;
  private readonly nMelody: number;
  private readonly m = new Matrix4();
  private readonly v = new Vector3();

  constructor(layout: Layout, parts: Parts, choreo: Choreography, mats: Materials) {
    const add = <T extends BufferGeometry>(g: T) => (this.geos.push(g), g);
    const mesh = (g: BufferGeometry, mat: Material, shadow = true) => {
      const me = new Mesh(add(g), mat);
      me.castShadow = shadow;
      me.receiveShadow = true;
      this.group.add(me);
      return me;
    };

    // ---- 音板 ----
    const strikeOf = new Map<string, { times: number[]; amps: number[] }>();
    for (const s of choreo.strikes) {
      const key = s.kind === 'melody' ? `m${s.course}:${s.bar}` : `b${s.midi}`;
      if (!strikeOf.has(key)) strikeOf.set(key, { times: [], amps: [] });
      const e = strikeOf.get(key)!;
      e.times.push(s.time);
      e.amps.push(Math.min(1.5, s.speed / 3));
    }
    for (const bar of parts.bars) {
      const e = strikeOf.get(bar.kind === 'melody' ? `m${bar.course}:${bar.index}` : `b${bar.midi}`) ?? { times: [], amps: [] };
      this.bars.push({ bar, ...e });
    }
    this.nMelody = parts.bars.filter((b) => b.kind === 'melody').length;
    const box = add(new BoxGeometry(1, 1, 1));
    this.melodyBars = new InstancedMesh(box, mats.brass, this.nMelody);
    this.bassBars = new InstancedMesh(box, mats.bronze, this.bars.length - this.nMelody);
    for (const im of [this.melodyBars, this.bassBars]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
    }
    this.update(-100);

    // ---- 支柱・脚・柱 ----
    const postGeo = add(new CylinderGeometry(1, 1, 1, 8));
    const postMesh = new InstancedMesh(postGeo, mats.iron, parts.posts.length);
    const up = new Vector3(0, 1, 0);
    const q = new Matrix4();
    parts.posts.forEach((p, i) => {
      const d = p.b.clone().sub(p.a);
      const len = Math.max(0.001, d.length());
      const mid = p.a.clone().add(p.b).multiplyScalar(0.5);
      const dir = d.normalize();
      const x = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : up.clone();
      const zAx = new Vector3().crossVectors(x, dir).normalize();
      const xAx = new Vector3().crossVectors(dir, zAx);
      q.makeBasis(xAx.multiplyScalar(p.r), dir.multiplyScalar(len), zAx.multiplyScalar(p.r)).setPosition(mid);
      postMesh.setMatrixAt(i, q);
    });
    postMesh.castShadow = true;
    postMesh.receiveShadow = true;
    this.group.add(postMesh);

    // ---- 台の板・桁・腕・爪 ----
    const boxGeos: BufferGeometry[] = [];
    const plankGeos: BufferGeometry[] = [];
    for (const b of parts.boxes) {
      const g = new BoxGeometry(2 * b.half[0], 2 * b.half[1], 2 * b.half[2]);
      g.applyMatrix4(new Matrix4().makeBasis(b.axes[0], b.axes[1], b.axes[2]).setPosition(b.center));
      // 薄く広い板は樫、それ以外は鉄
      (b.half[1] < 0.0095 && b.half[0] > 0.1 ? plankGeos : boxGeos).push(g);
    }
    if (plankGeos.length) mesh(mergeSimple(plankGeos), mats.oak);
    if (boxGeos.length) mesh(mergeSimple(boxGeos), mats.iron);

    // ---- レールとガラス管 ----
    mesh(mergeSimple(parts.rails.map((l) => tubeAlong(l.pts, l.r, 6))), mats.rail);
    const glass = mesh(mergeSimple(parts.tubes.map((l) => tubeAlong(l.pts, l.r, 14))), mats.glass, false);
    glass.renderOrder = 2;
    const ringGeos: BufferGeometry[] = [];
    for (const r of parts.rings) {
      const g = new TorusGeometry(parts.tubes[0].r + 0.0015, 0.0022, 6, 16);
      const t = r.tangent;
      g.applyMatrix4(new Matrix4().lookAt(new Vector3(), t, Math.abs(t.y) > 0.9 ? new Vector3(1, 0, 0) : up).setPosition(r.p));
      ringGeos.push(g);
    }
    if (ringGeos.length) mesh(mergeSimple(ringGeos), mats.brass);

    // ---- 漏斗と台座 ----
    const prof: Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const r = HOLE_R + ((BOWL_R - HOLE_R) * i) / 16;
      prof.push(new Vector2(r, bowlY(r)));
    }
    prof.push(new Vector2(BOWL_R + 0.03, bowlY(BOWL_R) + 0.02));
    mesh(new LatheGeometry(prof, 96), mats.felt);
    const rim = mesh(new TorusGeometry(BOWL_R + 0.03, 0.014, 8, 96), mats.brass);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = bowlY(BOWL_R) + 0.02;
    const plinth = mesh(new CylinderGeometry(BOWL_R + 0.03, BOWL_R + 0.08, bowlY(BOWL_R) + 0.02, 96, 1, true), mats.oak);
    plinth.position.y = (bowlY(BOWL_R) + 0.02) / 2;
    const pit = mesh(new CylinderGeometry(HOLE_R, HOLE_R, BOWL_Y0, 40, 1, true), mats.pit, false);
    pit.position.y = BOWL_Y0 / 2;

    // ---- 段の輪と頂上の冠、冠から中心の柱への梁 ----
    const tierYs = [...new Set(layout.courses.map((c) => c.deckY))];
    for (const y of [...tierYs.map((t) => t - 0.03), CROWN_Y]) {
      const ring = mesh(new TorusGeometry(PILLAR_R, 0.012, 8, 96), mats.iron);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
    }
    for (const a of PILLAR_ANGLES) {
      const beam = mesh(new BoxGeometry(PILLAR_R - LIFT_R, 0.02, 0.02), mats.iron);
      beam.position.set((Math.cos(a) * (PILLAR_R + LIFT_R)) / 2, CROWN_Y, (Math.sin(a) * (PILLAR_R + LIFT_R)) / 2);
      beam.rotation.y = -a;
    }
  }

  /** 打たれた音板・バーが沈んで戻る (フェルトの上で弾む)。t の関数 */
  update(t: number): void {
    const X = new Vector3();
    const Y = new Vector3();
    const Z = new Vector3();
    for (let i = 0; i < this.bars.length; i++) {
      const { bar: b, times, amps } = this.bars[i];
      let d = 0;
      // 直前の打撃 (二分探索)
      let lo = 0;
      let hi = times.length - 1;
      let j = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= t) {
          j = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      if (j >= 0) {
        const tau = (t - times[j]) / 0.012;
        if (tau < 12) d = 0.0016 * amps[j] * tau * Math.exp(1 - tau);
      }
      X.copy(b.axis).multiplyScalar(b.length);
      Y.copy(b.normal).multiplyScalar(b.thick);
      Z.crossVectors(b.axis, b.normal).multiplyScalar(b.width);
      this.v.copy(b.center).addScaledVector(b.normal, -d);
      this.m.makeBasis(X, Y, Z).setPosition(this.v);
      if (i < this.nMelody) this.melodyBars.setMatrixAt(i, this.m);
      else this.bassBars.setMatrixAt(i - this.nMelody, this.m);
    }
    this.melodyBars.instanceMatrix.needsUpdate = true;
    this.bassBars.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    this.melodyBars.dispose();
    this.bassBars.dispose();
  }
}
