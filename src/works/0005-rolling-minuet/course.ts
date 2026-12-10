import { Vector3 } from 'three';
import type { NoteEvent } from '../../core/timeline/types';
import { BALL_R, E_BAR, G, ROLL_ENERGY, UP, flightPosition, flightVelocity, reflectionResidual } from './physics';
import { Rail, bezierPoints } from './rail';

/**
 * 旋律のコース: 1 個の鉄球が、音符の数だけの音板に順に当たりながら下っていく道。
 *
 * 音板の位置と傾きは、楽譜の発音時刻から逆算して決める (前から順に 1 枚ずつ):
 *   1. 音板 i に、時刻 tᵢ に、速度 v で球が当たる (v は前の飛行の結果)
 *   2. 次の音までの時間 Δt に、球が「平面図の道筋」に沿って進み、ほどよく下るように、
 *      跳ね返ったあとの速度 w を決める。w は反射で作れる速度でなければならない:
 *        |w|² − (1 − e)(w·v) = e |v|²     (physics.ts の reflectionResidual)
 *      高さの下がり方を先に決め (Δt から決まる、跳ね続けられる下がり方)、それに合う水平の速さを
 *      この式から解く。速すぎ・遅すぎるときは水平の速さを制限し、高さのほうを式から解き直す
 *   3. 音板の法線は n = (w − v)/|w − v|。音板は n に垂直に傾け、球が中央 (振動の腹) に当たる位置に置く
 *   4. 球は Δt のあいだ放物線を飛び、次の音板に当たる。その点が音板 i+1 の位置になる
 * こうして作った道は、どの音板でも発音時刻ちょうどに球が当たり、跳ね返りでエネルギーが増えない。
 *
 * 長い音 (付点 2 分音符) のあいだは、球はガラス管のループや、らせんの滑り台を転がる。
 * 管の長さは、発音時刻に次の音板に届くように二分法で決める。
 */

export interface Plan {
  /** 最後の音のあとの回収樋の形 */
  exit: 'chute' | 'loop' | 'helix';
  /** 回収樋の終わり (球の中心、コースの座標) と、そこでの向き (単位ベクトル) */
  exitEnd: Vector3;
  exitDir: Vector3;
  /** 回収樋が下りていく高さ (コースの座標、コースの外側で) */
  exitDropY: number;
}

export interface Hit {
  readonly index: number;
  /** コースの始まり (1 音目) からの時刻 */
  readonly time: number;
  readonly midi: number;
  /** 当たる瞬間の球の中心 */
  readonly pos: Vector3;
  /** 音板の表の法線 */
  readonly normal: Vector3;
  /** 音板の長手方向 */
  readonly axis: Vector3;
  readonly vIn: Vector3;
  readonly vOut: Vector3;
}

export type Seg =
  | { kind: 'fall' | 'flight'; t0: number; t1: number; p0: Vector3; v0: Vector3 }
  | { kind: 'rail'; t0: number; t1: number; rail: Rail; style: 'tube' | 'rails' };

export interface Course {
  readonly hits: Hit[];
  /** 門が開いてから回収樋に着くまで (時刻はコースの 1 音目 = 0) */
  readonly segs: Seg[];
  readonly releaseTime: number;
  /** 門から放される位置 (球の中心) */
  readonly gate: Vector3;
  readonly endTime: number;
  readonly rails: { rail: Rail; style: 'tube' | 'rails' }[];
  /** 回収樋の仕掛け (ループ・らせん) を抜ける時刻 */
  readonly gimmickEndTime: number;
}

/** 門から最初の音板までの落下の高さ */
export const FIRST_DROP = 0.15;
/** 水平の速さの範囲 (m/s) */
export const U_MIN = 0.1;
export const U_MAX = 0.6;
/** 1 秒あたりに下がる高さ (跳ねる区間) */
export const DROP_RATE = 0.1;
/** これ以下の間は音板から音板へ跳ねる (8 分音符) */
export const HOP_MAX = 0.35;
/** レールへ飛び移る時間と、レールの端から次の音板までの時間 */
export const SLIDE_IN = 0.1;
export const SLIDE_OUT = 0.12;
/** U ターンのレールの出口の速さ */
export const TURN_EXIT_SPEED = 1.0;
/** 列の中で音板を左右に振る幅 */
export const ZIGZAG = 0.03;
/** 回収樋の仕掛けの寸法 */
export const LOOP_R = 0.11;
export const LOOP_SHIFT = 0.05;
export const HELIX_R = 0.12;
export const HELIX_TURNS = 2.5;
export const HELIX_DROP = 0.35;
/** 回収樋がコースの外側で下りるときの、最も外の音板からの距離 */
export const EXIT_CLEAR = 0.35;
/** レールへ飛び移るときの仰角 */
export const SLIDE_ELEVATION = (25 * Math.PI) / 180;

/** 跳ね続けられる (毎回同じ高さで跳ねる) 下がり方 */
export function steadyDrop(dt: number): number {
  return ((1 - E_BAR) / (1 + E_BAR)) * 0.5 * G * dt * dt;
}

/**
 * 跳ね返りの速度を決める。heading = 水平の進む向き、dt = 次の音まで、drop = 下がりたい高さ。
 * 戻り値の w は必ず反射で作れる速度。
 */
export function solveBounce(v: Vector3, heading: Vector3, dt: number, drop: number): Vector3 {
  const e = E_BAR;
  const hv = heading.x * v.x + heading.z * v.z;
  const vv = v.lengthSq();
  // まず高さを決めて、水平の速さを解く
  const vyT = (0.5 * G * dt * dt - drop) / dt;
  const c1 = vyT * vyT - (1 - e) * vyT * v.y - e * vv;
  const D1 = (1 - e) * (1 - e) * hv * hv - 4 * c1;
  let u = D1 >= 0 ? ((1 - e) * hv + Math.sqrt(D1)) / 2 : -1;
  let vy = vyT;
  if (!(u >= U_MIN && u <= U_MAX)) {
    // 水平の速さを範囲に収め、高さのほうを解き直す (足りなければ水平をさらに遅く)
    for (const cand of [Math.min(Math.max(u, U_MIN), U_MAX), U_MIN / 2, 0]) {
      const c2 = cand * cand - (1 - e) * cand * hv - e * vv;
      const D2 = (1 - e) * (1 - e) * v.y * v.y - 4 * c2;
      if (D2 >= 0) {
        u = cand;
        vy = ((1 - e) * v.y + Math.sqrt(D2)) / 2;
        break;
      }
    }
  }
  if (!(u >= 0)) throw new Error('Bounce cannot be solved');
  return new Vector3(heading.x * u, vy, heading.z * u);
}

/** 向きを決めた跳ね返り: 速さは反射の条件から決まる */
export function bounceToward(v: Vector3, dir: Vector3): Vector3 {
  const e = E_BAR;
  const d = dir.clone().normalize();
  const dv = d.dot(v);
  const m = ((1 - e) * dv + Math.sqrt((1 - e) * (1 - e) * dv * dv + 4 * e * v.lengthSq())) / 2;
  return d.multiplyScalar(m);
}

/** 時間に合うように、形の調整値 (param) を二分法で決めたレール */
function fitRail(make: (param: number) => Vector3[], v0: number, budget: number, lo: number, hi: number): Rail {
  let rail: Rail | null = null;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    rail = new Rail(make(mid), v0);
    if (rail.duration > budget) hi = mid;
    else lo = mid;
  }
  if (!rail || Math.abs(rail.duration - budget) > 1e-4 || rail.minSpeed < 0.05) throw new Error(`Rail cannot fit ${budget}s (got ${rail?.duration}, min speed ${rail?.minSpeed})`);
  return rail;
}

/**
 * 4 分音符以上のあいだの U ターンのレール (コースの座標: 列は ±x、折り返すごとに +z へずれる)。
 * 入口 (位置・速度) から、半径 R の半円を回って逆向きの列に入り、高さ yX で水平に飛び出す。
 * 高さは道のりに沿って 3 次エルミート曲線で入口の傾きから出口の水平へつなぐ。
 */
export function uTurnPoints(entry: Vector3, vEntry: Vector3, dir: number, yX: number, R: number): Vector3[] {
  const lead = 0.05;
  // 平面図の道筋
  const plan: [number, number][] = [];
  const n0 = 6;
  for (let i = 0; i <= n0; i++) plan.push([entry.x + dir * lead * (i / n0), entry.z]);
  const cx = entry.x + dir * lead;
  const cz = entry.z + R;
  const nArc = Math.max(16, Math.ceil((Math.PI * R) / 0.008));
  for (let i = 1; i <= nArc; i++) {
    const a = (Math.PI * i) / nArc;
    plan.push([cx + dir * R * Math.sin(a), cz - R * Math.cos(a)]);
  }
  for (let i = 1; i <= n0; i++) plan.push([cx - dir * lead * (i / n0), entry.z + 2 * R]);
  const cum = [0];
  for (let i = 1; i < plan.length; i++) cum.push(cum[i - 1] + Math.hypot(plan[i][0] - plan[i - 1][0], plan[i][1] - plan[i - 1][1]));
  const L = cum[cum.length - 1];
  const hv = Math.hypot(vEntry.x, vEntry.z);
  const m0 = vEntry.y / Math.max(hv, 1e-6);
  return plan.map(([x, z], i) => {
    const u = cum[i] / L;
    const h00 = 2 * u * u * u - 3 * u * u + 1;
    const h10 = u * u * u - 2 * u * u + u;
    const h01 = -2 * u * u * u + 3 * u * u;
    return new Vector3(x, h00 * entry.y + h10 * L * m0 + h01 * yX, z);
  });
}

export function barNormal(vIn: Vector3, vOut: Vector3): Vector3 {
  return new Vector3().subVectors(vOut, vIn).normalize();
}

/** 音板の長手方向: 法線に垂直で、進む向き (水平) にも垂直 */
export function barAxis(normal: Vector3, travel: Vector3): Vector3 {
  const t = new Vector3(travel.x, 0, travel.z);
  if (t.lengthSq() < 1e-8) t.set(1, 0, 0);
  t.normalize();
  const a = new Vector3().crossVectors(normal, t);
  if (a.lengthSq() < 1e-8) a.set(-t.z, 0, t.x);
  return a.normalize();
}

/**
 * 最後の音のあとの回収樋: 入口から +z (列の外) へ出て、仕掛け (ループ・らせん) を通り、
 * コースの外側 (z = outZ) で plan.exitDropY まで下りてから、コースの下をくぐって exitEnd へ。
 */
function exitPoints(plan: Plan, entry: Vector3, vEntry: Vector3, outZ: number): { pts: Vector3[]; gimmickEnd: number } {
  const dir = vEntry.clone().normalize();
  const pts: Vector3[] = [];
  const push = (q: Vector3[]) => pts.push(...(pts.length ? q.slice(1) : q));
  const tail = () => {
    const p = pts[pts.length - 1].clone();
    return { p, tan: new Vector3().subVectors(p, pts[pts.length - 2]).normalize() };
  };
  if (plan.exit === 'loop') {
    // 谷へ下り、縦のループ (横に少しずらして交差しない)
    const R = LOOP_R;
    const bottom = entry.clone().add(new Vector3(0, -0.4, 0.38));
    push(bezierPoints(entry, entry.clone().addScaledVector(dir, 0.18), bottom.clone().add(new Vector3(0, 0, -0.2)), bottom, 50));
    const n = 120;
    for (let i = 1; i <= n; i++) {
      const phi = (2 * Math.PI * i) / n;
      pts.push(bottom.clone().add(new Vector3((LOOP_SHIFT * i) / n, R * (1 - Math.cos(phi)), R * Math.sin(phi))));
    }
  } else if (plan.exit === 'helix') {
    // 外へ出て、縦軸のまわりを巻きながら下る
    const top = entry.clone().add(new Vector3(0, -0.12, 0.3));
    push(bezierPoints(entry, entry.clone().addScaledVector(dir, 0.12), top.clone().add(new Vector3(0, 0.03, -0.12)), top, 30));
    const R = HELIX_R;
    const center = top.clone().add(new Vector3(R, 0, 0));
    const n = Math.ceil((HELIX_TURNS * 2 * Math.PI * R) / 0.008);
    for (let i = 1; i <= n; i++) {
      const a = Math.PI + (HELIX_TURNS * 2 * Math.PI * i) / n;
      pts.push(new Vector3(center.x + R * Math.cos(a), top.y - HELIX_DROP * (i / n), center.z - R * Math.sin(a)));
    }
  } else {
    const q = entry.clone().add(new Vector3(0, -0.12, 0.25));
    push(bezierPoints(entry, entry.clone().addScaledVector(dir, 0.1), q.clone().add(new Vector3(0, 0.02, -0.1)), q, 30));
  }
  const gimmickEnd = pts.length - 1;
  // コースの外側で下りる
  {
    const { p, tan } = tail();
    const z = Math.max(outZ, p.z + 0.15);
    const q = new Vector3(p.x, plan.exitDropY, z);
    const d = p.distanceTo(q);
    push(bezierPoints(p, p.clone().addScaledVector(tan, d * 0.3), q.clone().add(new Vector3(0, d * 0.25, 0)), q, Math.ceil(d / 0.008)));
  }
  // コースの下をくぐって終点へ
  {
    const { p, tan } = tail();
    const end = plan.exitEnd;
    const d = p.distanceTo(end);
    push(bezierPoints(p, p.clone().addScaledVector(tan, d * 0.3), end.clone().addScaledVector(plan.exitDir, -d * 0.35), end, Math.ceil(d / 0.008)));
  }
  return { pts, gimmickEnd };
}

export function buildCourse(notes: readonly NoteEvent[], plan: Plan): Course {
  const t0 = notes[0].time;
  const times = notes.map((n) => n.time - t0);
  const hits: Hit[] = [];
  const segs: Seg[] = [];
  const rails: Course['rails'] = [];

  let P = new Vector3(0, 0, 0);
  const fallTime = Math.sqrt((2 * FIRST_DROP) / G);
  const gate = P.clone().add(new Vector3(0, FIRST_DROP, 0));
  segs.push({ kind: 'fall', t0: -fallTime, t1: 0, p0: gate, v0: new Vector3() });
  let v = new Vector3(0, -G * fallTime, 0);
  let dir = 1;
  let rowZ = 0;
  let side = 1;

  for (let i = 0; i < notes.length; i++) {
    const t = times[i];
    const last = i === notes.length - 1;
    const dt = last ? 0 : times[i + 1] - t;
    const kind = last ? 'exit' : dt <= HOP_MAX + 1e-9 ? 'hop' : 'turn';
    let w: Vector3;
    let heading: Vector3;
    if (kind === 'hop') {
      const aim = (u: number) => new Vector3(dir * u * dt, 0, rowZ + ZIGZAG * side - P.z).normalize();
      heading = aim(0.4);
      w = solveBounce(v, heading, dt, DROP_RATE * dt + steadyDrop(dt));
      heading = aim(Math.hypot(w.x, w.z));
      w = solveBounce(v, heading, dt, DROP_RATE * dt + steadyDrop(dt));
    } else if (kind === 'turn') {
      heading = new Vector3(dir, 0, 0);
      w = bounceToward(v, new Vector3(dir * Math.cos(SLIDE_ELEVATION), Math.sin(SLIDE_ELEVATION), 0));
    } else {
      heading = new Vector3(0, 0, 1);
      w = bounceToward(v, new Vector3(0, Math.sin(SLIDE_ELEVATION), Math.cos(SLIDE_ELEVATION)));
    }
    const normal = barNormal(v, w);
    hits.push({ index: i, time: t, midi: notes[i].midi, pos: P.clone(), normal, axis: barAxis(normal, heading), vIn: v.clone(), vOut: w.clone() });
    side = -side;

    if (kind === 'hop') {
      segs.push({ kind: 'flight', t0: t, t1: t + dt, p0: P.clone(), v0: w.clone() });
      P = flightPosition(P, w, dt);
      v = flightVelocity(w, dt);
      continue;
    }

    // レール・回収樋の口へ飛び移る
    segs.push({ kind: 'flight', t0: t, t1: t + SLIDE_IN, p0: P.clone(), v0: w.clone() });
    const entry = flightPosition(P, w, SLIDE_IN);
    const vEntry = flightVelocity(w, SLIDE_IN);
    const speed0 = vEntry.length();
    const tIn = t + SLIDE_IN;
    if (kind === 'exit') {
      const outZ = Math.max(...hits.map((h) => h.pos.z)) + EXIT_CLEAR;
      const ex = exitPoints(plan, entry, vEntry, outZ);
      const rail = new Rail(ex.pts, speed0);
      segs.push({ kind: 'rail', t0: tIn, t1: tIn + rail.duration, rail, style: plan.exit === 'chute' ? 'rails' : 'tube' });
      rails.push({ rail, style: plan.exit === 'chute' ? 'rails' : 'tube' });
      return { hits, segs, releaseTime: -fallTime, gate, endTime: tIn + rail.duration, rails, gimmickEndTime: tIn + rail.time[ex.gimmickEnd] };
    }
    const budget = dt - SLIDE_IN - SLIDE_OUT;
    // 出口の高さ: そこでの速さが TURN_EXIT_SPEED になる高さ (エネルギー保存)
    const yX = entry.y + ((speed0 * speed0 - TURN_EXIT_SPEED * TURN_EXIT_SPEED) * ROLL_ENERGY) / (2 * G);
    const d0 = dir;
    const rail = fitRail((R) => uTurnPoints(entry, vEntry, d0, yX, R), speed0, budget, 0.03, 1.2);
    segs.push({ kind: 'rail', t0: tIn, t1: tIn + rail.duration, rail, style: 'rails' });
    rails.push({ rail, style: 'rails' });
    const exitP = rail.points[rail.points.length - 1].clone();
    const vExit = rail.exitVelocity();
    segs.push({ kind: 'flight', t0: t + dt - SLIDE_OUT, t1: t + dt, p0: exitP, v0: vExit.clone() });
    P = flightPosition(exitP, vExit, SLIDE_OUT);
    v = flightVelocity(vExit, SLIDE_OUT);
    dir = -dir;
    rowZ = exitP.z;
  }
  throw new Error('unreachable');
}

/** コース上の球の位置 (時刻はコースの 1 音目 = 0)。範囲外なら false */
export function coursePosition(course: Course, t: number, out: Vector3): boolean {
  const segs = course.segs;
  if (t < segs[0].t0 || t > segs[segs.length - 1].t1) return false;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const sg = segs[lo];
  if (sg.kind === 'rail') sg.rail.positionAt(t - sg.t0, out);
  else flightPosition(sg.p0, sg.v0, t - sg.t0, out);
  return true;
}

export { BALL_R, UP, reflectionResidual };
