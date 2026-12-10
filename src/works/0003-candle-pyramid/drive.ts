import { createIntegralTable, smoothstep } from '../../core/math';
import { OMEGA, STOP_LEAD, STOP_STEP_TIME, angularVelocity, discAngle } from './choreography';
import { GEARS, RIM_TEETH, PUMP_TEETH, TIER1_RATIO, TIER2_RATIO } from './layout';
import { VERSES, VERSE_SECONDS } from './score';

/**
 * 段を回す仕掛けと、雪を吹き上げるポンプの運動 (音楽時刻 t の純粋な関数)。
 *
 * ・主軸 (羽根車・円盤) は一定の速さで回り続ける。段を載せた筒は主軸のまわりを自由に回り、
 *   固定の梁に吊った歯車箱を通して、主軸より速く回される (下段は同じ向きに 3 倍、上段は逆向きに 3.6 倍)。
 * ・歯車箱の出口の歯車と筒のあいだには摩擦クラッチがある。止め車のカムが
 *   2 節目の頭で下段の、3 節目の頭で上段のクラッチをつなぎ、演奏が終わると両方を切る。
 * ・クラッチがつながると、摩擦で段が滑りながら加速し、歯車の速さに追いつく (速さは連続)。
 *   切れると軸受けの摩擦でゆっくり止まる。逆回りしたり、歯車より速く回ったりはしない。
 * ・ポンプは円盤の縁の歯車で回り、櫛と同じカムでつながる (1 節目の直前から 3 節目の終わりまで)。
 */

/** 止め車が送られる時刻 (choreography の stopSteps と同じ式) */
export const STOP_STEPS: readonly number[] = Array.from({ length: VERSES + 1 }, (_, v) => v * VERSE_SECONDS - STOP_LEAD);

/** クラッチがつながって (切れて) から、段が歯車の速さに追いつく (止まる) までの時間 */
export const TIER1_SPIN_UP = 3.2;
export const TIER2_SPIN_UP = 2.6;
export const TIER_SPIN_DOWN = 6.5;

/** 下段のクラッチがつながる時刻 (2 節目の止め車の送り)、上段 (3 節目)、両方が切れる時刻 (終わり) */
export const TIER1_ENGAGE = STOP_STEPS[1];
export const TIER2_ENGAGE = STOP_STEPS[2];
export const TIERS_RELEASE = STOP_STEPS[3];

/** smoothstep を時刻で積分したもの: ∫_{-∞}^{t} S((τ - t0) / T) dτ */
function rampIntegral(t: number, t0: number, T: number): number {
  if (t <= t0) return 0;
  if (t >= t0 + T) return T / 2 + (t - t0 - T);
  const u = (t - t0) / T;
  return T * (u * u * u - (u * u * u * u) / 2);
}

function tierState(t: number, ratio: number, engage: number, spinUp: number): { angle: number; omega: number } {
  // 主軸は演奏中は一定速 OMEGA (クラッチの操作はすべて一定速の区間で起こる)
  const w = ratio * OMEGA;
  const up = smoothstep(engage, engage + spinUp, t);
  const down = smoothstep(TIERS_RELEASE, TIERS_RELEASE + TIER_SPIN_DOWN, t);
  return {
    omega: w * (up - down),
    angle: w * (rampIntegral(t, engage, spinUp) - rampIntegral(t, TIERS_RELEASE, TIER_SPIN_DOWN)),
  };
}

/** 下段 (中央の柱) の回転角と角速度。上から見て反時計回りが正 (円盤と同じ向き) */
export function tier1(t: number): { angle: number; omega: number } {
  return tierState(t, TIER1_RATIO, TIER1_ENGAGE, TIER1_SPIN_UP);
}

/** 上段の回転角と角速度 (逆回り) */
export function tier2(t: number): { angle: number; omega: number } {
  return tierState(t, TIER2_RATIO, TIER2_ENGAGE, TIER2_SPIN_UP);
}

/** クラッチのてこの位置 0 (切) .. 1 (入)。止め車の送りに合わせて動く */
export function clutchLever(t: number, engage: number): number {
  const h = STOP_STEP_TIME / 2;
  return smoothstep(engage - h, engage + h, t) * (1 - smoothstep(TIERS_RELEASE - h, TIERS_RELEASE + h, t));
}

/**
 * 歯車の回転角 (主軸と、固定の軸で回る中間歯車と、筒の上に遊んでいるクラッチの入力側の歯車)。
 * 噛み合う歯車は逆向きに、歯数に反比例した速さで回る。
 */
export function gearAngle(body: 'shaft' | 'idlerA' | 'idlerC' | 'idlerD' | 'clutchA' | 'clutchB', t: number): number {
  const a = discAngle(t);
  const G = GEARS;
  switch (body) {
    case 'shaft':
      return a;
    case 'idlerA':
      return (-a * G.p1.teeth) / G.a1.teeth;
    case 'idlerC':
      return (-a * G.p2.teeth) / G.c1.teeth;
    case 'idlerD':
      return (a * G.p2.teeth * G.c2.teeth) / (G.c1.teeth * G.d1.teeth);
    case 'clutchA':
      return a * TIER1_RATIO;
    case 'clutchB':
      return a * TIER2_RATIO;
  }
}

/** ポンプの小歯車の回転角 (円盤の縁の歯車に噛む。逆向き) */
export function pumpPinionAngle(t: number): number {
  return -discAngle(t) * (RIM_TEETH / PUMP_TEETH);
}

/** ポンプのクラッチ 0..1 (櫛と同じカム: 1 節目の直前につながり、3 節目のあとに切れる) */
export function pumpClutch(t: number): number {
  const h = STOP_STEP_TIME / 2;
  return smoothstep(STOP_STEPS[0] - h, STOP_STEPS[0] + h, t) * (1 - smoothstep(STOP_STEPS[VERSES] - h, STOP_STEPS[VERSES] + h, t));
}

/** ポンプの流量 (全速を 1 とする)。円盤の速さに比例し、液体の慣性で 0.6 秒ほど遅れて立ち上がる */
export const PUMP_LAG = 0.6;
export function pumpFlow(t: number): number {
  return pumpClutch(t - PUMP_LAG / 2) * (angularVelocity(t) / OMEGA);
}

/** 流量の累積 (全速で流した秒数に相当) */
export function createPumpVolume(from: number, to: number): (t: number) => number {
  return createIntegralTable(from, to, pumpFlow, 0.005);
}
