import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, type BufferGeometry } from 'three';
import { createIntegralTable, smoothstep } from '../../../core/math';
import { SHUTTLE_COUNT } from '../harp';
import type { ShuttlePlan } from '../shuttles';
import { BASE } from './body';
import type { Materials } from './materials';

/** 紙の送りの速さ (m/s) */
export const ROLL_SPEED = 0.03;
/** 紙の厚さ (m) と、巻き芯の半径 */
export const PAPER_T = 0.0001;
export const CORE_R = 0.016;
export const TRACKER_X = -0.05;
export const SPOOL_TAKE_X = -0.255;
export const SPOOL_SUPPLY_X = 0.17;
export const STRIP = { y: 0.0925, w: 0.064, z: BASE.z - 0.04 } as const;
const TRACK_PITCH = 0.0068;
const POOL = 200;

/**
 * 台座の窓の中: 演奏の手順を穿った紙の巻物 (ロール)。
 * 紙は右の供給リールから左の巻き取りリールへ一定の速さで送られ、穴 (台車ごとに 1 列、8 列) が
 * 読み取りの真鍮の棒の上を通った瞬間に、その台車が弦をはじく。
 * リールの半径は巻かれた紙の量で変わり (r² = r₀² + 長さ·厚さ/π)、回転角は送った長さを半径で積分したもの。
 * 送りと同じ歯車で回る調速機の羽根が、窓の右端で回る。
 */
export class PaperRoll {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly sigma: Float64Array;
  private readonly track: Int32Array;
  private readonly holes: InstancedMesh;
  private readonly take: Mesh;
  private readonly supply: Mesh;
  private readonly fly: Group;
  private readonly fed: (t: number) => number;
  private readonly total: number;
  private readonly m = new Matrix4();

  constructor(plan: ShuttlePlan, startTime: number, endTime: number, mats: Materials) {
    const add = <T extends BufferGeometry>(g: T) => (this.geos.push(g), g);
    // 紙の送り: 演奏の始まりの少し前に動き出し、終わると止まる
    const run0 = startTime + 0.4;
    const run1 = endTime;
    this.fed = createIntegralTable(startTime - 1, endTime + 4, (t) => ROLL_SPEED * smoothstep(run0, run0 + 1, t) * (1 - smoothstep(run1, run1 + 1.5, t)), 0.01);
    this.total = this.fed(endTime + 4) + 0.5;
    const plucks = [...plan.plucks].sort((a, b) => a.time - b.time);
    this.sigma = Float64Array.from(plucks, (p) => this.fed(p.time));
    this.track = Int32Array.from(plucks, (p) => p.shuttle);

    const S = STRIP;
    const strip = new Mesh(add(new PlaneGeometry(SPOOL_SUPPLY_X - SPOOL_TAKE_X, S.w)), mats.paper);
    strip.position.set((SPOOL_TAKE_X + SPOOL_SUPPLY_X) / 2, S.y, S.z);
    strip.receiveShadow = true;
    this.group.add(strip);
    // 読み取りの棒 (紙の裏) と、紙を押さえる上下の真鍮の小片
    const bar = new Mesh(add(new BoxGeometry(0.006, S.w + 0.012, 0.004)), mats.brass);
    bar.position.set(TRACKER_X, S.y, S.z - 0.003);
    this.group.add(bar);
    for (const s of [-1, 1]) {
      const clip = new Mesh(add(new BoxGeometry(0.01, 0.005, 0.003)), mats.brass);
      clip.position.set(TRACKER_X, S.y + s * (S.w / 2 + 0.002), S.z + 0.0015);
      this.group.add(clip);
    }
    // 穴 (見えている範囲のものだけ並べる)
    const holeGeo = add(new PlaneGeometry(0.003, 0.0042));
    this.holes = new InstancedMesh(holeGeo, mats.hole, POOL);
    this.holes.count = 0;
    this.holes.frustumCulled = false;
    this.group.add(this.holes);
    // リール (紙の巻き)
    const spoolGeo = add(new CylinderGeometry(1, 1, S.w + 0.002, 32));
    this.take = new Mesh(spoolGeo, mats.paper);
    this.supply = new Mesh(spoolGeo, mats.paper);
    for (const sp of [this.take, this.supply]) {
      const flangeGeo = add(new CylinderGeometry(0.034, 0.034, 0.003, 32));
      for (const s of [-1, 1]) {
        const f = new Mesh(flangeGeo, mats.brass);
        f.position.y = s * (S.w / 2 + 0.003);
        this.group.add(f);
        (sp.userData.flanges ??= []).push(f);
      }
      const mark = new Mesh(add(new BoxGeometry(0.004, S.w + 0.003, 0.002)), mats.walnut);
      sp.add(mark);
      sp.userData.mark = mark;
      this.group.add(sp);
    }
    // 調速機の羽根
    this.fly = new Group();
    const blade = new Mesh(add(new BoxGeometry(0.05, 0.028, 0.0015)), mats.brass);
    this.fly.add(blade);
    const axle = new Mesh(add(new CylinderGeometry(0.002, 0.002, 0.08, 8)), mats.steel);
    this.fly.add(axle);
    this.fly.position.set(0.27, S.y, S.z - 0.04);
    this.group.add(this.fly);
  }

  /** 巻き取った長さ s のときの、巻き取り側・供給側の半径 */
  radii(s: number): [number, number] {
    return [Math.sqrt(CORE_R * CORE_R + (s * PAPER_T) / Math.PI), Math.sqrt(CORE_R * CORE_R + ((this.total - s) * PAPER_T) / Math.PI)];
  }

  update(t: number): void {
    const s = this.fed(t);
    const [rt, rs] = this.radii(s);
    const S = STRIP;
    // 紙はリールの手前側の接線を通る
    const place = (sp: Mesh, x: number, r: number, angle: number) => {
      sp.position.set(x, S.y, S.z - r);
      sp.scale.set(r, 1, r);
      sp.rotation.y = angle;
      const mark = sp.userData.mark as Mesh;
      mark.position.set(0, 0, 1);
      mark.scale.set(1 / r, 1, 1 / r);
      for (const f of sp.userData.flanges as Mesh[]) {
        f.position.x = x;
        f.position.z = S.z - r;
      }
    };
    // 回転角 = ∫ ds / r = (2π / 厚さ)(r(s) − r₀)
    place(this.take, SPOOL_TAKE_X, rt, (-2 * Math.PI * (rt - CORE_R)) / PAPER_T);
    const rs0 = this.radii(0)[1];
    place(this.supply, SPOOL_SUPPLY_X, rs, (-2 * Math.PI * (rs0 - rs)) / PAPER_T);
    this.fly.rotation.y = (s / ROLL_SPEED) * 2 * Math.PI * 2.5;

    // 窓に見えている穴: 紙の座標 σ が [s + (左端 − 読み取り位置), s + (右端 − 読み取り位置)] にあるもの
    const lo = s + (SPOOL_TAKE_X + 0.01 - TRACKER_X);
    const hi = s + (SPOOL_SUPPLY_X - 0.01 - TRACKER_X);
    let j = lowerBound(this.sigma, lo);
    let n = 0;
    while (j < this.sigma.length && this.sigma[j] <= hi && n < POOL) {
      const x = TRACKER_X + (this.sigma[j] - s);
      const y = S.y + (this.track[j] - (SHUTTLE_COUNT - 1) / 2) * TRACK_PITCH;
      this.m.makeTranslation(x, y, S.z + 0.0004);
      this.holes.setMatrixAt(n++, this.m);
      j++;
    }
    this.holes.count = n;
    this.holes.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
  }
}

function lowerBound(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
