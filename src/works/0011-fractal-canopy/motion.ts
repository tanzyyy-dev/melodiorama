import { smoothstep } from '../../core/math';
import { lastIndexAtOrBefore, type NoteEvent } from '../../core/timeline/types';
import {
  BAR_ANGLE, DRUM, GROUND_RATIO, PLATES, TRACKS, WEIGHT, WHEEL, groundPlate, readerAngle, trackOf, trackPlate,
  type Plate, type Track,
} from './layout';
import {
  BASS, CANON_LAG, ENTRY, GROUND, PROGRAM_NOTES, STEPS_PER_BAR, VIOLINS, voiceStep, type ProgramNote, type Score,
} from './score';

export const START_TIME = -7;
export const TAIL = 7.5;
/** 前奏: 止め金が外れる → 調速機の羽根が回り始める → 胴が速さに乗る */
export const BRAKE_OFF = [-6.4, -5.8] as const;
export const DRIVE_UP = [-5.6, -1.4] as const;
/** 終わり: 最後の和音のあと、止め金が羽根を押さえて胴が止まる (最後の和音からの秒数) */
export const DRIVE_DOWN = [0.08, 0.42] as const;
export const BRAKE_ON = [0.05, 0.3] as const;

/**
 * 槌の運動。読み取りの鍵がピンに押し上げられると、引き線で槌が板から引き離され (ばねが縮む)、
 * ピンの後ろの崖で鍵が落ちた瞬間に、ばねの力で一定の角加速度 ALPHA で板へ戻って打つ。
 * 打ったあとは反発係数 E で跳ね返り、止め爪にかかって板の少し上 (REST) で止まる。
 */
export const ALPHA = 150;
export const E = 0.4;
export const REST = 0.05;
const LIFT_MIN = 0.06;
const LIFT_MAX = 0.3;
export const MIN_TOP = REST / (E * E) * 1.08;
export const fallTime = (top: number) => Math.sqrt(2 * top / ALPHA);
export const impactSpeed = (top: number) => Math.sqrt(2 * ALPHA * top);
export function settleTime(top: number): number {
  const w = E * impactSpeed(top);
  return (w + Math.sqrt(w * w - 2 * ALPHA * REST)) / ALPHA;
}
export const desiredTop = (velocity: number) => 0.24 + 0.5 * velocity;
const TOP_MAX = desiredTop(1);

export interface Strike {
  readonly note: NoteEvent;
  readonly plate: Plate;
  readonly voice: number;
  readonly liftStart: number;
  readonly release: number;
  /** 槌が板に当たる時刻 (この時刻に音を鳴らす) */
  readonly time: number;
  readonly settle: number;
  readonly top: number;
  /** 楽譜どおりの強さに対する、実際の打つ速さの比 */
  readonly strength: number;
}

export interface Lane {
  readonly plate: Plate;
  readonly strikes: readonly Strike[];
  readonly liftStarts: readonly number[];
}

/** 単調増加する時刻の関数を表にして、逆関数も引けるようにする */
function monotoneTable(from: number, to: number, rate: (t: number) => number, dt = 0.002) {
  const n = Math.ceil((to - from) / dt) + 1;
  const values = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const t = from + i * dt;
    values[i] = values[i - 1] + 0.5 * (rate(t - dt) + rate(t)) * dt;
  }
  const at = (t: number) => {
    const x = (t - from) / dt;
    if (x <= 0) return values[0];
    if (x >= n - 1) return values[n - 1];
    const i = Math.floor(x);
    return values[i] + (values[i + 1] - values[i]) * (x - i);
  };
  const inverse = (v: number) => {
    if (v <= values[0]) return from;
    if (v >= values[n - 1]) return to;
    const i = lastIndexAtOrBefore(values, v);
    const span = values[i + 1] - values[i];
    return from + (i + (span > 0 ? (v - values[i]) / span : 0)) * dt;
  };
  return { at, inverse };
}

/** 楽譜の強さに近い振り上げ角を、前の打撃から戻る時間に収まるよう選ぶ */
function chooseTop(velocity: number, time: number, free: number): number {
  let top = desiredTop(velocity);
  while (top > MIN_TOP && time - free < fallTime(top) + LIFT_MIN) top -= 0.005;
  return Math.max(top, MIN_TOP);
}

/** 読み取り列 0 (第 1 ヴァイオリン) と低音の輪の最初の一巡で、ピンの形を決める */
function planReference(notes: readonly { note: NoteEvent; plate: Plate }[]) {
  const free = new Map<number, number>();
  return notes.map(({ note, plate }) => {
    const top = chooseTop(note.velocity, note.time, free.get(plate.index) ?? -Infinity);
    const release = note.time - fallTime(top);
    const liftStart = release - Math.min(LIFT_MAX, release - (free.get(plate.index) ?? -Infinity));
    free.set(plate.index, note.time + settleTime(top));
    return { note, plate, top, release, liftStart };
  });
}

export function buildMotion(score: Score) {
  const final = score.final;
  const drive = (t: number) => smoothstep(DRIVE_UP[0], DRIVE_UP[1], t) *
    (1 - smoothstep(final + DRIVE_DOWN[0], final + DRIVE_DOWN[1], t));
  // 胴は楽譜の 1 小節で BAR_ANGLE 回る (テンポの揺れは調速機の速さの変化として現れる)
  const secondsAt = (t: number) => {
    const step = Math.floor(score.stepAt(t));
    return score.timeAtStep(step + 1) - score.timeAtStep(step);
  };
  const rate = (t: number) => drive(t) * BAR_ANGLE / STEPS_PER_BAR / secondsAt(t);
  const drum = monotoneTable(START_TIME, final + TAIL, rate);
  const drumAngle = drum.at;

  const byKey = new Map(PROGRAM_NOTES.map((n) => [`${n.at}:${n.midi}`, n]));
  const programOf = (note: NoteEvent): ProgramNote => {
    const step = Math.round(score.stepAt(note.time));
    const at = step - ENTRY - note.voice * CANON_LAG;
    const found = byKey.get(`${at}:${note.midi}`);
    if (!found) throw new Error(`Note ${note.id} is not on the drum`);
    return found;
  };

  // 第 1 ヴァイオリンの打撃からピンを決める
  const first = score.notes.filter((n) => n.voice === 0);
  const reference = planReference(first.map((note) => {
    const track = trackOf(programOf(note));
    return { note, plate: trackPlate(0, track) };
  }));
  const pins = reference.map((r) => {
    const track = trackOf(programOf(r.note));
    return {
      track: track.index,
      /** 胴の上の角度 (読み取り列 0 の位置から、回転と逆向きに測る) */
      lift: readerAngle(0) - drumAngle(r.liftStart),
      release: readerAngle(0) - drumAngle(r.release),
      height: DRUM.pinHeight * (r.top - REST) / (TOP_MAX - REST),
      top: r.top,
      program: programOf(r.note),
    };
  });
  const pinOf = new Map(pins.map((p) => [`${p.program.at}:${p.program.midi}`, p]));

  // 読み取り列 k は同じピンを、胴が 2k 小節ぶん余計に回った時に読む
  const strikes: Strike[] = [];
  for (const note of score.notes) {
    if (note.voice >= VIOLINS) continue;
    const pin = pinOf.get(`${programOf(note).at}:${note.midi}`)!;
    const reader = readerAngle(note.voice);
    const release = drum.inverse(reader - pin.release);
    const liftStart = drum.inverse(reader - pin.lift);
    const time = release + fallTime(pin.top);
    strikes.push({
      note, plate: trackPlate(note.voice, TRACKS[pin.track]), voice: note.voice, liftStart, release, time,
      settle: time + settleTime(pin.top), top: pin.top,
      strength: impactSpeed(pin.top) / impactSpeed(desiredTop(note.velocity)),
    });
  }

  // 低音の輪: 胴の GROUND_RATIO 倍の速さで回り、1 回転で 8 音。最初の一巡からピンを決める
  const wheelAngle = (t: number) => GROUND_RATIO * drumAngle(t);
  const bass = score.notes.filter((n) => n.voice === BASS);
  const cycle0 = planReference(bass.slice(0, GROUND.length).map((note) => ({ note, plate: groundPlate(note.midi) })));
  const wheelPins = cycle0.map((r, j) => ({
    index: j,
    plate: r.plate,
    lift: WHEEL.reader - wheelAngle(r.liftStart),
    release: WHEEL.reader - wheelAngle(r.release),
    height: DRUM.pinHeight * 2.2 * (r.top - REST) / (TOP_MAX - REST),
    top: r.top,
  }));
  for (const [i, note] of bass.entries()) {
    const pin = wheelPins[i % GROUND.length];
    const turns = 2 * Math.PI * Math.floor(i / GROUND.length);
    const release = drum.inverse((WHEEL.reader - pin.release + turns) / GROUND_RATIO);
    const liftStart = drum.inverse((WHEEL.reader - pin.lift + turns) / GROUND_RATIO);
    const time = release + fallTime(pin.top);
    strikes.push({
      note, plate: pin.plate, voice: BASS, liftStart, release, time, settle: time + settleTime(pin.top), top: pin.top,
      strength: impactSpeed(pin.top) / impactSpeed(desiredTop(note.velocity)),
    });
  }
  strikes.sort((a, b) => a.time - b.time || a.note.id - b.note.id);

  const lanes: Lane[] = PLATES.map((plate) => {
    const list = strikes.filter((s) => s.plate === plate).sort((a, b) => a.liftStart - b.liftStart);
    return { plate, strikes: list, liftStarts: list.map((s) => s.liftStart) };
  });
  const laneOf = (plate: Plate) => lanes[plate.index];

  const drumTotal = drumAngle(final + TAIL);
  const weight = (t: number) => WEIGHT.top - WEIGHT.drop * drumAngle(t) / drumTotal;
  const brake = (t: number) => smoothstep(BRAKE_OFF[0], BRAKE_OFF[1], t) -
    smoothstep(final + BRAKE_ON[0], final + BRAKE_ON[1], t);
  const fly = (t: number) => 600 * drumAngle(t);

  return {
    strikes, lanes, laneOf, pins, wheelPins, drumAngle, wheelAngle, weight, brake, fly, drumTotal,
    /** 読み取り列 voice の、トラック track の鍵が打つ板 */
    keyPlate: (voice: number, track: Track) => trackPlate(voice, track),
    voiceStep,
  };
}
export type Motion = ReturnType<typeof buildMotion>;

/** 槌の振り上げ角 (板の上の接触位置から離れる向きが正) と、ピンに押された鍵の持ち上がり (0..1) */
export function hammerAt(lane: Lane, t: number): { phi: number; key: number; omega: number } {
  const i = lastIndexAtOrBefore(lane.liftStarts, t);
  const s = lane.strikes[i];
  if (!s || t >= s.settle) return { phi: REST, key: 0, omega: 0 };
  const lifted = (s.top - REST) / (TOP_MAX - REST);
  if (t < s.release) {
    const u = (t - s.liftStart) / (s.release - s.liftStart);
    return { phi: REST + (s.top - REST) * u, key: u * lifted, omega: 0 };
  }
  // 鍵はピンの崖から落ちて、ばねで溝の底へ戻る (30 ms)
  const key = lifted * (1 - smoothstep(s.release, s.release + 0.03, t));
  if (t < s.time) {
    const dt = t - s.release;
    return { phi: s.top - 0.5 * ALPHA * dt * dt, key, omega: -ALPHA * dt };
  }
  const dt = t - s.time;
  const w = E * impactSpeed(s.top);
  return { phi: w * dt - 0.5 * ALPHA * dt * dt, key, omega: w - ALPHA * dt };
}
