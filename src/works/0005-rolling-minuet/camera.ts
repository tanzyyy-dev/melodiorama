import { PerspectiveCamera, Vector3 } from 'three';
import { smoothstep } from '../../core/math';
import { landscapeness } from '../../core/render/framing';
import { ballPosition, type Choreography } from './choreography';
import type { Layout } from './layout';

/** フレーズごとのカメラの構え: 区画の外向きからの方位のずれ (rad)・仰角・距離 (m) */
const STYLE: { az: number; el: number; dist: number }[] = [
  { az: 0.35, el: 0.24, dist: 0.85 },
  { az: -0.45, el: 0.16, dist: 0.75 },
  { az: 0.6, el: 0.32, dist: 0.9 },
  { az: -0.2, el: 0.12, dist: 0.7 },
];

/** 全体を見る構え (前奏・終わり・動きを減らす設定) */
const WIDE = { target: new Vector3(0, 2.0, 0), az: -0.6, el: 0.22, dist: 6.4 };

/**
 * カメラワーク: 主役はフレーズごとに走る 1 個の鉄球。
 * 球の位置を少し前の時刻まで平均した点を見つめ、球が跳ねる細かい上下には付いていかない。
 * フレーズの変わり目では、次の球が待つ門へ視線を移す (コースは 90° ずつ隣の区画にあるので、
 * カメラは装置のまわりを 1 フレーズごとに回っていく)。前奏と終わりだけ装置の全体を見せる。
 * すべて音楽時刻 t の関数。
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 0.02, 80);
  private readonly p = new Vector3();
  private readonly acc = new Vector3();
  private readonly look = new Vector3();
  private readonly base = new Vector3();
  private readonly starts: number[];
  /** フレーズの球を追うのをやめる時刻 (回収樋の仕掛けを抜けたところ) */
  private readonly until: number[];
  private readonly angles: number[];

  constructor(
    private readonly layout: Layout,
    private readonly choreo: Choreography,
    private readonly startTime: number,
    private readonly lastTime: number,
  ) {
    this.starts = layout.runs.map((r) => r.t0);
    this.until = layout.runs.map((r, j) => {
      const tl = r.t0 + r.course.hits[r.course.hits.length - 1].time;
      const next = j + 1 < layout.runs.length ? layout.runs[j + 1].t0 : tl + 3;
      return r.course.exit === 'chute' ? tl + 0.03 : Math.max(tl + 0.03, Math.min(r.t0 + r.course.gimmickEndTime, next - 0.35));
    });
    // 区画の方角を、回り続ける向きにつなげる
    this.angles = [];
    let prev = 0;
    for (const r of layout.runs) {
      let a = Math.atan2(r.course.er.z, r.course.er.x);
      while (a < prev - 1e-6) a += 2 * Math.PI;
      if (this.angles.length === 0) a = Math.atan2(r.course.er.z, r.course.er.x);
      this.angles.push(a);
      prev = a;
    }
  }

  /** フレーズ j の球の、[t − win/2, t + win/2] の平均位置 (追うのをやめた後は、その時刻の位置) */
  private subject(j: number, t: number, win: number, out: Vector3): Vector3 {
    const track = this.choreo.runTracks[j];
    out.set(0, 0, 0);
    let n = 0;
    for (let k = 0; k < 8; k++) {
      const tk = Math.min(t + win * (k / 7 - 0.5), this.until[j]);
      if (ballPosition(this.choreo, track, tk, this.p)) {
        out.add(this.p);
        n++;
      }
    }
    if (n === 0) return out.copy(this.layout.runs[j].course.gate);
    return out.divideScalar(n);
  }

  /** フレーズ j から j+1 へ移る重み (0..1) */
  private handoff(j: number, t: number): number {
    if (j + 1 >= this.starts.length) return 0;
    const next = this.starts[j + 1];
    return smoothstep(this.until[j], next - 0.03, t);
  }

  update(t: number, aspect: number, reducedMotion: boolean): void {
    const cam = this.camera;
    const land = landscapeness(aspect);
    cam.fov = 50 - 10 * land;
    cam.aspect = aspect;

    // 全体の構えとの混ぜ具合
    const follow = reducedMotion ? 0 : smoothstep(this.startTime + 1, -0.6, t) * (1 - smoothstep(this.lastTime + 1.5, this.lastTime + 7, t));

    // いま見ているフレーズ
    let j = 0;
    while (j + 1 < this.starts.length && this.until[j] <= t) j++;
    const w = j > 0 && t < this.starts[j] ? 1 - this.handoff(j - 1, t) : 0;
    const jPrev = Math.max(0, j - 1);
    // 見つめる点 (短い平均) と、カメラの位置の基準 (長い平均)
    const lookNow = this.subject(j, t, 0.35, new Vector3()).lerp(this.subject(j, t, 0, this.acc), 0.5);
    const baseNow = this.subject(j, t, 1.2, new Vector3());
    if (w > 0) {
      lookNow.lerp(this.subject(jPrev, t, 0.35, new Vector3()).lerp(this.subject(jPrev, t, 0, this.acc), 0.5), w);
      baseNow.lerp(this.subject(jPrev, t, 1.2, this.acc), w);
    }
    const sj = STYLE[j % STYLE.length];
    const sp = STYLE[jPrev % STYLE.length];
    const mix = (a: number, b: number) => a + (b - a) * w;
    const angle = mix(this.angles[j], this.angles[jPrev]);
    const az = angle + mix(sj.az, sp.az);
    const el = mix(sj.el, sp.el);
    // 縦長の画面では少し離れる
    const dist = mix(sj.dist, sp.dist) * (1.2 - 0.3 * land);

    this.look.copy(lookNow);
    this.base.copy(baseNow);
    const pos = new Vector3(
      this.base.x + Math.cos(az) * Math.cos(el) * dist,
      this.base.y + Math.sin(el) * dist,
      this.base.z + Math.sin(az) * Math.cos(el) * dist,
    );

    // 全体の構え
    const wideDist = WIDE.dist * (1.25 - 0.3 * land);
    const wideAz = WIDE.az + 0.04 * (t - this.startTime);
    const widePos = new Vector3(
      WIDE.target.x + Math.cos(wideAz) * Math.cos(WIDE.el) * wideDist,
      WIDE.target.y + Math.sin(WIDE.el) * wideDist,
      WIDE.target.z + Math.sin(wideAz) * Math.cos(WIDE.el) * wideDist,
    );
    const f = follow * follow * (3 - 2 * follow);
    cam.position.copy(widePos).lerp(pos, f);
    this.look.lerpVectors(WIDE.target, lookNow, f);
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();
  }
}
