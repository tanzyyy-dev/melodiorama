import { Vector3 } from 'three';

/**
 * 物理の定数と基本の式。単位はメートル・秒 (装置は実寸)。
 *
 * ・鉄球: 直径 25 mm の鋼球
 * ・跳ね返り: 当たった面の法線方向の速さだけが反発係数 e 倍になって向きが変わり、接線方向の速さは
 *   そのまま (球の回転と摩擦は無視)。エネルギーは必ず減る
 * ・飛行: 重力だけの放物線 (空気抵抗は無視)
 * ・レールの上: 滑らずに転がる球の運動エネルギーは並進の 7/5 倍なので、速さは
 *   v² = v₀² + (10/7) g (y₀ − y) で決まる (転がり摩擦は無視)
 */
export const G = 9.81;
export const BALL_R = 0.0125;
/** 焼き入れ鋼の音板と鋼球の反発係数 */
export const E_BAR = 0.9;
/** 転がる球の運動エネルギーは並進の 7/5 倍 */
export const ROLL_ENERGY = 7 / 5;

export const UP = new Vector3(0, 1, 0);

/** 放物線: 時刻 dt 後の位置 */
export function flightPosition(p0: Vector3, v0: Vector3, dt: number, out = new Vector3()): Vector3 {
  return out.set(p0.x + v0.x * dt, p0.y + v0.y * dt - 0.5 * G * dt * dt, p0.z + v0.z * dt);
}

export function flightVelocity(v0: Vector3, dt: number, out = new Vector3()): Vector3 {
  return out.set(v0.x, v0.y - G * dt, v0.z);
}

/** 反射: 法線成分だけ -e 倍 */
export function reflect(v: Vector3, n: Vector3, e: number, out = new Vector3()): Vector3 {
  const vn = v.dot(n);
  return out.copy(v).addScaledVector(n, -(1 + e) * vn);
}

/**
 * 跳ね返ったあとの速度 w が、入ってきた速度 v から反射で作れる条件:
 *   |w|² − (1 − e)(w·v) = e |v|²
 * (法線 n = (w − v)/|w − v| のとき、法線成分が −e 倍・接線成分がそのまま、と同値)
 */
export function reflectionResidual(v: Vector3, w: Vector3, e: number): number {
  return w.lengthSq() - (1 - e) * w.dot(v) - e * v.lengthSq();
}

/** 音板の長さ (両端自由の棒: 振動数 ∝ 厚さ / 長さ²)。基準: C4 (261.6 Hz) で ref */
export function freeBarLength(frequency: number, ref: number, refFrequency = 261.6256): number {
  return ref * Math.sqrt(refFrequency / frequency);
}
