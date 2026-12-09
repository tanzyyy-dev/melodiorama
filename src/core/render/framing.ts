/**
 * 画面の縦横比に応じたカメラ距離の計算。
 * PC 向けの構図を縮小するのではなく、「被写体の幅と高さがどちらも収まる距離」を
 * 画面ごとに求めることで、縦長画面では幅、横長画面では高さを基準に構図を作る。
 */
export interface FitInput {
  /** 被写体の幅 (ワールド単位) */
  width: number;
  /** 被写体の高さ (ワールド単位) */
  height: number;
  /** 被写体の奥行きの半分 (手前側の面までの距離補正) */
  depth: number;
  /** 垂直画角 (度) */
  fovDeg: number;
  aspect: number;
}

export function fitDistance({ width, height, depth, fovDeg, aspect }: FitInput): number {
  const tanV = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const tanH = tanV * aspect;
  const dW = width / 2 / tanH;
  const dH = height / 2 / tanV;
  return Math.max(dW, dH) + depth;
}

/** 距離 d で見える高さ */
export function visibleHeight(distance: number, fovDeg: number): number {
  return 2 * distance * Math.tan(((fovDeg * Math.PI) / 180) / 2);
}

/** 縦長ほど 0、横長ほど 1 になる値 (構図の補間用) */
export function landscapeness(aspect: number): number {
  return Math.min(1, Math.max(0, (aspect - 0.6) / (1.6 - 0.6)));
}

/**
 * 非一様な時刻のキーフレームを通る 3 次エルミート補間 (Catmull-Rom 型)。
 * カメラワークを音楽時刻の純粋な関数として表すために使う。
 */
export function splineAt(times: readonly number[], values: readonly number[], t: number): number {
  const n = times.length;
  if (n === 0) return 0;
  if (t <= times[0]) return values[0];
  if (t >= times[n - 1]) return values[n - 1];
  let i = 0;
  while (i < n - 2 && times[i + 1] <= t) i++;
  const t0 = times[i];
  const t1 = times[i + 1];
  const h = t1 - t0;
  const u = (t - t0) / h;
  const slope = (k: number) => {
    if (k <= 0 || k >= n - 1) return 0; // 端では止まる
    return (values[k + 1] - values[k - 1]) / (times[k + 1] - times[k - 1]);
  };
  const m0 = slope(i) * h;
  const m1 = slope(i + 1) * h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * values[i] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * values[i + 1] + (u3 - u2) * m1;
}
