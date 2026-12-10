import { mulberry32 } from '../../core/math';
import { START_TIME } from './choreography';
import { createPumpVolume, pumpFlow } from './drive';
import { GLOBE_RM, GLOBE_Y, JET_ANGLES, SNOW_E_BOTTOM, SNOW_E_TOP } from './layout';

/**
 * スノードームの雪 (2 枚のガラスのあいだの液体に沈む雪片) の動き。音楽時刻 t の純粋な関数。
 *
 * 雪片は閉じた循環をする:
 *   1. 底の溝 (ガラスを受ける輪の上) の 4 か所の吸い込み口のまわりに積もっている。
 *   2. ポンプの噴流が、吸い込み口から 1 片ずつ揚げ管 (ガラス管) に吸い込み、上まで運ぶ。
 *      管の中の速さ = 流れの速さ − 沈む速さ。流れが止まると、管の中の雪片は沈んで吸い込み口へ戻る。
 *   3. 管の出口 (上の方) から出ると、液体の中を終端速度でゆっくり沈む。
 *      ガラスの斜面の上では、斜面に沿った重さの成分だけで滑り降りる (速さ ∝ cos 仰角)。
 *      出口の流れで左右に広がり、ひらひらと揺れながら降りる。
 *   4. 底の溝に着くと、溝の傾きに沿っていちばん近い吸い込み口まで滑り、また積もる。
 * 上昇するのは揚げ管の中で、ポンプが回っているときだけ。雪片の数は変わらない。
 * 位置は事前に計算した区間の列 (積もる・揚がる・沈む・滑る) から求める。
 */

export const FLAKE_COUNT = 480;
/** 液体の中を沈む終端速度 (ワールド単位/秒) */
export const SINK_SPEED = 0.45;
/** 揚げ管の中の流れの速さ (ポンプ全速時) */
export const TUBE_FLOW = 2.4;
/** 底の溝を滑る速さ */
export const SLIDE_SPEED = 0.5;
/** ポンプが全速のとき、1 本の管が雪片を 1 片吸い込むごとに流れる量 (全速での秒数) */
const PICK_VOLUME = 1 / 14;
/** 管の口のすぐ前から管に入るまでの最短の距離 (積もった場所が遠ければ、その距離を吸い寄せられる) */
const INTAKE_MIN = 0.05;
const TUBE_LEN = GLOBE_RM * (SNOW_E_TOP - SNOW_E_BOTTOM);
/** 雪片が沈む区間の仰角を、斜面を滑る運動の解析解で求めるための量 ψ = asinh(tan e) */
const PSI_TOP = Math.asinh(Math.tan(SNOW_E_TOP));
const PSI_BOTTOM = Math.asinh(Math.tan(SNOW_E_BOTTOM));
/** 出口から底まで沈むのにかかる時間 */
export const FALL_TIME = (GLOBE_RM * (PSI_TOP - PSI_BOTTOM)) / SINK_SPEED;

/** 底の溝の高さと、溝の中ほどの水平半径 (溝の中では高さは変わらない) */
export const TROUGH_Y = GLOBE_Y + GLOBE_RM * Math.sin(SNOW_E_BOTTOM);
const TROUGH_H = GLOBE_RM * Math.cos(SNOW_E_BOTTOM);

interface Pile {
  kind: 'pile';
  t0: number;
  phi: number;
  /** 溝の中ほどからの水平方向のずれ */
  dr: number;
}
interface Lift {
  kind: 'lift';
  t0: number;
  jet: number;
  /** 吸い込まれた時点の流量の累積 */
  v0: number;
  from: Pile;
  /** 積もった場所から管の口までの、溝に沿った距離 */
  intake: number;
}
interface Fall {
  kind: 'fall';
  t0: number;
  jet: number;
  spread: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  dr: number;
}
interface Slide {
  kind: 'slide';
  t0: number;
  t1: number;
  phi0: number;
  phi1: number;
  dr: number;
}
type Segment = Pile | Lift | Fall | Slide;

export interface FlakePosition {
  x: number;
  y: number;
  z: number;
}

export interface Snow {
  readonly count: number;
  readonly end: number;
  /** 雪片 i の位置 */
  position(i: number, t: number, out: FlakePosition): FlakePosition;
  /** 雪片 i の、時刻 t での区間の種類 (テスト用) */
  phase(i: number, t: number): Segment['kind'];
  /** 管の中の雪片の、管に沿った位置 (テスト用) */
  readonly tubeLength: number;
}

function wrapAngle(a: number): number {
  const TAU = Math.PI * 2;
  return ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

function nearestJet(phi: number): number {
  let best = 0;
  let bd = Infinity;
  JET_ANGLES.forEach((a, j) => {
    const d = Math.abs(wrapAngle(phi - a));
    if (d < bd) {
      bd = d;
      best = j;
    }
  });
  return best;
}

/** 出口からの経過時間 τ における仰角 (斜面に沿って滑り降りる: de/dt = -(v/R)·cos e の解) */
export function fallElevation(tau: number): number {
  return Math.atan(Math.sinh(PSI_TOP - (SINK_SPEED * tau) / GLOBE_RM));
}

function fallAzimuth(seg: Fall, tau: number): number {
  const spread = seg.spread * (1 - Math.exp(-tau / 2.4));
  const sway = seg.swayAmp * Math.sin(seg.swayFreq * tau + seg.swayPhase) * (1 - Math.exp(-tau / 0.8));
  return JET_ANGLES[seg.jet] + spread + sway;
}

export function buildSnow(end: number): Snow {
  const from = START_TIME - 1;
  const volume = createPumpVolume(from, end + 1);
  const rand = mulberry32(1224);
  const segments: Segment[][] = Array.from({ length: FLAKE_COUNT }, () => []);
  const queues: number[][] = JET_ANGLES.map(() => []);

  const pileAt = (jet: number, side: number, t0: number): Pile => ({
    kind: 'pile',
    t0,
    phi: JET_ANGLES[jet] + side * (0.02 + 0.24 * rand() * rand()),
    dr: (rand() - 0.5) * 0.06,
  });

  // 最初はすべて吸い込み口のまわりに積もっている
  for (let i = 0; i < FLAKE_COUNT; i++) {
    const jet = i % JET_ANGLES.length;
    const p = pileAt(jet, rand() < 0.5 ? -1 : 1, from);
    segments[i].push(p);
    queues[jet].push(i);
  }

  // 時間を刻んで進める (事前計算。描画はこの結果の区間を引くだけ)
  const dt = 1 / 120;
  const inTube = new Map<number, Lift>();
  const arrivals: { t: number; flake: number; jet: number }[] = [];
  const picked = JET_ANGLES.map(() => 0);
  for (let t = from; t <= end; t += dt) {
    const v = volume(t);
    // 底に着いて滑り終えた雪片を、吸い込み口の列に加える
    for (let k = arrivals.length - 1; k >= 0; k--) {
      const a = arrivals[k];
      if (a.t <= t) {
        queues[a.jet].push(a.flake);
        arrivals.splice(k, 1);
      }
    }
    // 管の中の雪片: 上に着いたら出口から沈み始め、流れが弱まって口まで戻ったら積もる
    for (const [i, lift] of inTube) {
      const s = TUBE_FLOW * (v - lift.v0) - SINK_SPEED * (t - lift.t0);
      if (s >= TUBE_LEN + lift.intake) {
        inTube.delete(i);
        const seg: Fall = {
          kind: 'fall',
          t0: t,
          jet: lift.jet,
          spread: (rand() * 2 - 1) * (Math.PI / 4) * 1.05,
          swayAmp: 0.015 + 0.03 * rand(),
          swayFreq: 1.2 + 1.6 * rand(),
          swayPhase: rand() * Math.PI * 2,
          dr: (rand() - 0.5) * 0.07,
        };
        segments[i].push(seg);
        const landT = t + FALL_TIME;
        const landPhi = fallAzimuth(seg, FALL_TIME);
        const jet = nearestJet(landPhi);
        const side = Math.sign(wrapAngle(landPhi - JET_ANGLES[jet])) || 1;
        const pile = pileAt(jet, side, 0);
        const dist = Math.abs(wrapAngle(pile.phi - landPhi)) * GLOBE_RM * Math.cos(SNOW_E_BOTTOM);
        const slideT = dist / SLIDE_SPEED;
        segments[i].push({ kind: 'slide', t0: landT, t1: landT + slideT, phi0: landPhi, phi1: landPhi + wrapAngle(pile.phi - landPhi), dr: pile.dr });
        pile.t0 = landT + slideT;
        segments[i].push(pile);
        arrivals.push({ t: pile.t0, flake: i, jet });
      } else if (s < 0 && t > lift.t0 + 0.05) {
        inTube.delete(i);
        // 管の中を沈んで口から出て、吸い込まれる前の場所に戻る
        segments[i].push({ ...lift.from, t0: t });
        queues[lift.jet].unshift(i);
      }
    }
    // 吸い込み: 流量が PICK_VOLUME 流れるごとに、各管が列の先頭の 1 片を吸い込む
    // (流れが沈む速さに勝てるときだけ吸い込む)
    if (TUBE_FLOW * pumpFlow(t) > 2 * SINK_SPEED) {
      JET_ANGLES.forEach((_, j) => {
        const n = Math.floor(v / PICK_VOLUME + j / JET_ANGLES.length);
        while (picked[j] < n) {
          picked[j]++;
          const i = queues[j].shift();
          if (i === undefined) continue;
          const prev = segments[i][segments[i].length - 1] as Pile;
          const intake = Math.max(INTAKE_MIN, Math.hypot(Math.abs(wrapAngle(JET_ANGLES[j] - prev.phi)) * TROUGH_H, prev.dr));
          const lift: Lift = { kind: 'lift', t0: t, jet: j, v0: v, from: prev, intake };
          segments[i].push(lift);
          inTube.set(i, lift);
        }
      });
    } else {
      // 止まっているあいだは吸い込みの数を流量に合わせておく (再開したとき一度に吸い込まない)
      JET_ANGLES.forEach((_, j) => (picked[j] = Math.floor(v / PICK_VOLUME + j / JET_ANGLES.length)));
    }
  }

  const starts = segments.map((list) => list.map((s) => s.t0));

  const segmentAt = (i: number, t: number): Segment => {
    const ts = starts[i];
    let lo = 0;
    let hi = ts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ts[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return segments[i][lo];
  };

  const place = (phi: number, e: number, dr: number, out: FlakePosition) => {
    const r = GLOBE_RM + dr;
    const h = r * Math.cos(e);
    out.x = Math.cos(phi) * h;
    out.z = Math.sin(phi) * h;
    out.y = GLOBE_Y + r * Math.sin(e);
    return out;
  };

  const trough = (phi: number, dr: number, out: FlakePosition) => {
    const h = TROUGH_H + dr;
    out.x = Math.cos(phi) * h;
    out.z = Math.sin(phi) * h;
    out.y = TROUGH_Y;
    return out;
  };

  const position = (i: number, t: number, out: FlakePosition): FlakePosition => {
    const seg = segmentAt(i, t);
    switch (seg.kind) {
      case 'pile':
        return trough(seg.phi, seg.dr, out);
      case 'slide': {
        const u = Math.min(1, Math.max(0, (t - seg.t0) / (seg.t1 - seg.t0)));
        return trough(seg.phi0 + (seg.phi1 - seg.phi0) * u, seg.dr * u, out);
      }
      case 'fall': {
        const tau = Math.min(t - seg.t0, FALL_TIME);
        const e = fallElevation(tau);
        // 出口を離れると液の中に散らばり、底に近づくと溝の中ほどに収まる
        // (隙間の中の揺れは水平方向だけ。高さは斜面を滑る運動だけで決まる)
        const dr = seg.dr * (1 - Math.exp(-tau / 0.6)) * Math.min(1, (e - SNOW_E_BOTTOM) * 4);
        const phi = fallAzimuth(seg, tau);
        const h = GLOBE_RM * Math.cos(e) + dr;
        out.x = Math.cos(phi) * h;
        out.z = Math.sin(phi) * h;
        out.y = GLOBE_Y + GLOBE_RM * Math.sin(e);
        return out;
      }
      case 'lift': {
        const s = Math.max(0, TUBE_FLOW * (volume(t) - seg.v0) - SINK_SPEED * (t - seg.t0));
        const phiJet = JET_ANGLES[seg.jet];
        if (s < seg.intake) {
          const u = s / seg.intake;
          return trough(seg.from.phi + wrapAngle(phiJet - seg.from.phi) * u, seg.from.dr * (1 - u), out);
        }
        const e = Math.min(SNOW_E_TOP, SNOW_E_BOTTOM + (s - seg.intake) / GLOBE_RM);
        return place(phiJet, e, 0, out);
      }
    }
  };

  return {
    count: FLAKE_COUNT,
    end,
    position,
    phase: (i, t) => segmentAt(i, t).kind,
    tubeLength: TUBE_LEN,
  };
}
