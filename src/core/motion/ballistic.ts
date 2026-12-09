/**
 * 放物線運動の逆算。「時刻 t0 に p0 を出て、時刻 t1 にちょうど p1 へ着く」初速を求める。
 * 発音時刻に物体を正確に到着させるための基本部品。物理シミュレーションと違い、
 * 誤差が蓄積せず、任意の時刻の位置を直接計算できる。
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function solveLaunch(p0: Vec3, p1: Vec3, duration: number, gravity: number): Vec3 {
  return {
    x: (p1.x - p0.x) / duration,
    y: (p1.y - p0.y) / duration + 0.5 * gravity * duration,
    z: (p1.z - p0.z) / duration,
  };
}

/** 発射から tau 秒後の位置 */
export function ballisticAt(p0: Vec3, v0: Vec3, tau: number, gravity: number, out: Vec3): Vec3 {
  out.x = p0.x + v0.x * tau;
  out.y = p0.y + v0.y * tau - 0.5 * gravity * tau * tau;
  out.z = p0.z + v0.z * tau;
  return out;
}
