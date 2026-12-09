/**
 * 螺旋のカリヨン (Spiral Carillon) の寸法と物理定数。
 *
 * 物理的な装置として、次の法則を守る (docs/DESIGN_GUIDELINES.md「2. 物理法則」)。
 * ・音高はバーの長さだけで決まる。断面が一定の棒の曲げ振動では f ∝ 1/L² なので、
 *   半音上がるごとに長さは 2^(-1/24) 倍になる。
 * ・バーは振動の節 (両端から 0.224L) を 2 本の螺旋レールで支える (実物の鉄琴と同じ)。
 * ・1 音につき 1 個の鉄球が、バーの真上の管から自由落下して外端を打つ。
 * ・鉄球は閉じた循環をする: 管 → バー → ガラスケース → フェルト張りの漏斗 → 中央の溜め
 *   → リフト (唯一、球を持ち上げる部品。ゼンマイで回る) → 分配の輪 → 管。
 * ・46 本のバーは 1 周 (7.5° 刻み) に並ぶので、各バーを含む鉛直面には他のバーがなく、
 *   落ちる球・跳ね返る球・漏斗を転がる球は、その面の中だけを動く。
 */
import type { Vec3 } from '../../core/motion/ballistic';

export type { Vec3 };

export const LOW_MIDI = 36; // C2
export const HIGH_MIDI = 81; // A5
/** 1 周を 48 等分し、46 本を並べる (最高音と最低音の間に 2 区画ぶんの隙間) */
export const STEP_ANGLE = (Math.PI * 2) / 48;
export const ANGLE0 = Math.PI * 0.5;
export const BASE_Y = 0.78;
export const STEP_Y = 0.085;
/** バー外端 (打点側) の半径。すべてのバーの外端はこの円筒上にそろう */
export const BAR_END_R = 1.25;
/** 最低音 (C2) のバーの長さ */
export const BAR_L0 = 0.9;
export const BAR_THICKNESS = 0.04;
export const BAR_WIDTH = 0.085;
/** 振動の節の位置 (両端からの比率)。自由-自由の棒の 1 次モード */
export const NODE_RATIO = 0.224;

/** 見た目の重力加速度 (単位/秒²) */
export const GRAVITY = 30;
/** 転がる球の加速度の係数 (中実球: 並進 + 回転で 5/7) */
export const ROLL_FACTOR = 5 / 7;
/** 鉄球の半径。循環してどの管にも入るので、すべて同じ大きさ */
export const BALL_R = 0.05;
/** 管の出口から打点までの落下距離 */
export const DROP = 0.5;
/** 鉄球がバーの角に当たる位置のずれ (球の半径に対する比) */
export const EDGE_OFFSET = 0.3;
/** 鉄球とバーの反発係数 (エネルギーの多くはバーの振動=音になる) */
export const RESTITUTION_BAR = 0.25;
/** ガラスケース */
export const CASING_R = 1.52;
export const RESTITUTION_GLASS = 0.3;
/** 管 (と分配の輪) の中心線の半径: バー外端の角に当たるよう、わずかに外側 */
export const TUBE_R = BAR_END_R + BALL_R * EDGE_OFFSET;

/* ---------------- 台座の漏斗 ---------------- */

/** 台座の上端 (漏斗の外縁、ガラスケースの足元) */
export const PLINTH_TOP = 0.32;
/** 漏斗の勾配 (中心へ向かって下る)。表面はフェルト張りで、落ちた球は跳ねずに止まる */
export const FLOOR_SLOPE = 0.06;
/** 中央の溜めの穴 (この半径より内側へ転がり込むと、穴に落ちる) */
export const HOLE_R = 0.48;
/** 穴の中央に立つリフトの台 */
export const HUB_R = 0.2;

export function floorY(r: number): number {
  return PLINTH_TOP - (CASING_R - r) * FLOOR_SLOPE;
}
/** 漏斗の上に載った球の中心の、表面からの鉛直方向の高さ */
export const FLOOR_BALL_DY = BALL_R * Math.hypot(1, FLOOR_SLOPE);
const FLOOR_SIN = FLOOR_SLOPE / Math.hypot(1, FLOOR_SLOPE);
const FLOOR_COS = 1 / Math.hypot(1, FLOOR_SLOPE);
/** 漏斗を転がる球の加速度 */
export const FLOOR_ACCEL = ROLL_FACTOR * GRAVITY * FLOOR_SIN;
/** 漏斗を中心へ下る向き (半径方向の内向き成分, 鉛直成分) */
export const FLOOR_DIR = { inward: FLOOR_COS, down: FLOOR_SIN };

/* ---------------- 管と弾倉 ---------------- */

/** 管の下部 (弾倉) に待機させる球の数 */
export const MAG_K = 3;
/** 出口の爪が開いてから、上の球を留めているピンが外れるまで */
export const ESC_DELAY = 0.12;
/** ピンが外れて、弾倉の球が 1 個分 (2R) 落ちる時間 */
export const SHIFT_TIME = Math.sqrt((2 * 2 * BALL_R) / GRAVITY);

/* ---------------- 分配の輪 ---------------- */

/** 輪は最高音の先の隙間から始まり、最低音 → 最高音の順に全管の上を 1 周しながら下る */
export const RING_START_ANGLE = ANGLE0 - STEP_ANGLE;
export const RING_STEPS = 47;
/** 輪全体での高さの差 (ゆるい下り勾配) */
export const RING_DROP = 0.2;

export function register(midi: number): number {
  return Math.min(1, Math.max(0, (midi - LOW_MIDI) / (HIGH_MIDI - LOW_MIDI)));
}

export function barAngle(midi: number): number {
  return ANGLE0 + (midi - LOW_MIDI) * STEP_ANGLE;
}

export function barY(midi: number): number {
  return BASE_Y + (midi - LOW_MIDI) * STEP_Y;
}

export function barTopY(midi: number): number {
  return barY(midi) + BAR_THICKNESS / 2;
}

/** 長さ: f ∝ 1/L² より、L = L0 · 2^(-(m - m0)/24) */
export function barLength(midi: number): number {
  return BAR_L0 * Math.pow(2, -(midi - LOW_MIDI) / 24);
}

/** バー内端 (中心側) の半径 */
export function barInnerR(midi: number): number {
  return BAR_END_R - barLength(midi);
}

/** バー中央の半径 (振動の腹) */
export function barCenterR(midi: number): number {
  return BAR_END_R - barLength(midi) / 2;
}

/** 内側・外側の節の半径 (支持レールの位置) */
export function nodeRadii(midi: number): [number, number] {
  const L = barLength(midi);
  return [BAR_END_R - L * (1 - NODE_RATIO), BAR_END_R - L * NODE_RATIO];
}

/** 支持レールの中心の高さ */
export function railY(midi: number): number {
  return barY(midi) - BAR_THICKNESS / 2 - 0.022;
}

export function polar(angle: number, r: number, y: number): Vec3 {
  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r };
}

/** 打撃の瞬間の鉄球の中心 (バー外端の上角に接する) */
export function contactPoint(midi: number): Vec3 {
  const d = BALL_R * EDGE_OFFSET;
  return polar(barAngle(midi), TUBE_R, barTopY(midi) + Math.sqrt(BALL_R * BALL_R - d * d));
}

/** 管の出口 (爪の上) で鉄球が待つ位置 */
export function gatePoint(midi: number): Vec3 {
  const c = contactPoint(midi);
  return { x: c.x, y: c.y + DROP, z: c.z };
}

/** 管の出口から打点までの落下時間 */
export const DROP_TIME = Math.sqrt((2 * DROP) / GRAVITY);

/** 輪の上の位置 u (0 = 始点, 区画単位) の、球の中心の高さ */
export const RING_Y0 = gatePoint(HIGH_MIDI).y + 2 * BALL_R * MAG_K + 0.12 + (RING_DROP * (HIGH_MIDI - LOW_MIDI + 1)) / RING_STEPS;
export function ringY(u: number): number {
  return RING_Y0 - (RING_DROP * u) / RING_STEPS;
}
export function ringAngle(u: number): number {
  return RING_START_ANGLE + u * STEP_ANGLE;
}
/** 音高 midi の管の口がある輪の位置 */
export function ringU(midi: number): number {
  return midi - LOW_MIDI + 1;
}
export function ringPoint(u: number): Vec3 {
  return polar(ringAngle(u), TUBE_R, ringY(u));
}
/** 輪の弧長 / u */
export const RING_DS_DU = Math.hypot(TUBE_R * STEP_ANGLE, RING_DROP / RING_STEPS);
export const RING_ACCEL = (ROLL_FACTOR * GRAVITY * (RING_DROP / RING_STEPS)) / RING_DS_DU;

/* ---------------- 中央のリフト ---------------- */

/** リフトのガラス筒 */
export const COLUMN_R = 0.17;
/** 球が昇る案内溝の半径と方角 (輪の始点の方角。頂上でそのまま外へ転がり出る) */
export const LANE_R = 0.09;
export const LANE_ANGLE = RING_START_ANGLE;
/** コイルのピッチ (1 回転で球が昇る高さ) */
export const LIFT_PITCH = 0.13;
/** 装置の稼働 1 秒あたりのコイルの回転数 (= 運べる球の数) */
export const LIFT_RATE = 5.5;
/** 頂上から輪の始点への樋の落差 */
export const CHUTE_DROP = 0.35;
export const LIFT_TOP_Y = RING_Y0 + CHUTE_DROP;
/** 球が溜めから現れる高さ (台の上端のすぐ上) */
export const LIFT_BOTTOM_Y = PLINTH_TOP + 0.12;
export const LIFT_SPAN = (LIFT_TOP_Y - LIFT_BOTTOM_Y) / LIFT_PITCH;
export const CHUTE_START = polar(LANE_ANGLE, LANE_R, LIFT_TOP_Y);
/**
 * 頂上では、コイルの最上段が球を水平な棚へ押し出す (動力はリフトから)。
 * 球は棚を等速で転がって次の球から離れ、それから樋を下る。
 */
export const KICK_SPEED = 1.5;
export const LEDGE_LEN = 0.2;
export const LEDGE_END = polar(LANE_ANGLE, LANE_R + LEDGE_LEN, LIFT_TOP_Y);
export const CHUTE_END = polar(RING_START_ANGLE, TUBE_R, RING_Y0);

/* ---------------- 溢れ管 ---------------- */

/** 輪の終点 (最高音の先の隙間)。どの管にも入らなかった球はここから漏斗へ落ちる */
export const OVERFLOW_ANGLE = ringAngle(RING_STEPS);
/** 溢れ管の下端のひじ管が、落ちてきた球を内向きに送り出す速さ */
export const ELBOW_SPEED = 1.6;

export const TOWER_MID = (barY(LOW_MIDI) + barY(HIGH_MIDI)) / 2;
