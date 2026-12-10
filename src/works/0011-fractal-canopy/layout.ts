import { midiToFrequency } from '../../core/timeline/types';
import { GROUND, PROGRAM_NOTES, STEPS_PER_BAR, type ProgramNote } from './score';

/**
 * 寸法はメートル。床が y = 0、台座の正面 (胴の窓) が +z。
 *
 * 樹は自己相似: 幹 (深さ 0) の先が 3 本の大枝 (深さ 1) に分かれ、その先がそれぞれ 3 本 (深さ 2)、
 * さらに 3 本 (深さ 3)。どの枝も「親の枝を 1/√2 に縮めたもの」で、枝に付く 9 枚の青銅の板も同じ比で縮む。
 * 厚さの一定な両端自由の板は f ∝ 1/L² なので、1/√2 に縮むと振動数はちょうど 2 倍 (1 オクターブ上)。
 * 枝分かれを 1 段上るごとに、同じ音階が 1 オクターブ上で現れる。
 */

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, s: number): Vec3 => vec(a.x * s, a.y * s, a.z * s);
export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a));
/** a + b·s + c·u */
export const along = (a: Vec3, b: Vec3, s: number, c?: Vec3, u = 0): Vec3 =>
  c ? vec(a.x + b.x * s + c.x * u, a.y + b.y * s + c.y * u, a.z + b.z * s + c.z * u) : add(a, scale(b, s));

/** 両端自由の一様な板: f = (4.730² / 2π L²)·√(E t² / 12ρ)。鐘用の青銅 */
export const BRONZE = { E: 105e9, rho: 8600 };
export const THICKNESS = 0.005;
const BEAM = 4.730 ** 2 / (2 * Math.PI);

export function barFrequency(len: number, thickness = THICKNESS, material = BRONZE): number {
  return BEAM / len ** 2 * Math.sqrt(material.E * thickness ** 2 / (12 * material.rho));
}
export function barLength(f: number, thickness = THICKNESS, material = BRONZE): number {
  return Math.sqrt(BEAM / f * Math.sqrt(material.E * thickness ** 2 / (12 * material.rho)));
}

/** 1 本の枝に付く 9 枚の板の音 (D からの半音数): D E F# G A B C C# D' — ニ長調の音階と、ハ音 */
export const SCALE = [0, 2, 4, 5, 7, 9, 10, 11, 12] as const;
/** 幹の板の一番下 (D2) */
export const ROOT_MIDI = 38;
export const DEPTHS = 4;
export const RATIO = Math.SQRT1_2;
export const BRANCHES = 3;

/** 台座 (胴の箱) */
export const PLINTH = { w: 1.5, d: 1.0, h: 0.92 };
/** 幹の長さ・太さ (深さ d の枝はこれの RATIO^d 倍) */
export const TRUNK_LENGTH = 1.42;
export const TRUNK_RADIUS = 0.07;
/** 枝の開き (親の軸からの角度) と、上へのそり */
export const SPREAD = 0.72;
export const LEAN = 0.55;
/** 板の向きは葉と同じ黄金角で枝を回る */
export const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** 枝の板が並ぶ外側の範囲 (ラジアン) */
export const OUTER = 3.6;
/** 板の面の傾き (枝の軸から) */
export const TILT = 0.85;
/** 板の幅は長さの比で、支えの節は端から 0.224 L */
export const WIDTH_RATIO = 0.21;
export const NODE = 0.224;
/** 板を付ける範囲 (枝の付け根からの割合)。分かれ目の近くには付けない */
export const PLATE_FROM = 0.32;
export const PLATE_TO = 0.96;

export interface Branch {
  readonly index: number;
  readonly depth: number;
  /** 根から見た枝分かれの番号 (大枝 = 声部, 子, 孫) */
  readonly path: readonly number[];
  readonly parent: number;
  readonly base: Vec3;
  readonly axis: Vec3;
  /** 軸に垂直な基準方向 (p, q) */
  readonly p: Vec3;
  readonly q: Vec3;
  readonly length: number;
  readonly radius: number;
  /** 親に対する縮尺 RATIO^depth */
  readonly scale: number;
  readonly tip: Vec3;
}

function perpendicular(axis: Vec3, hint: Vec3): Vec3 {
  const p = sub(hint, scale(axis, dot(hint, axis)));
  return length(p) > 1e-6 ? normalize(p) : normalize(cross(axis, vec(0, 0, 1)));
}

function buildTree(): Branch[] {
  const branches: Branch[] = [];
  const up = vec(0, 1, 0);
  const grow = (depth: number, path: number[], parent: number, base: Vec3, axis: Vec3, p: Vec3) => {
    const s = RATIO ** depth;
    const q = cross(axis, p);
    const len = TRUNK_LENGTH * s;
    const index = branches.length;
    const branch: Branch = {
      index, depth, path, parent, base, axis, p, q, length: len, radius: TRUNK_RADIUS * s, scale: s,
      tip: along(base, axis, len),
    };
    branches.push(branch);
    if (depth + 1 >= DEPTHS) return;
    for (let i = 0; i < BRANCHES; i++) {
      // 3 本の子は軸のまわりに 120° ずつ。段ごとに 60° ずらして、孫が親の兄弟の隙間に入るようにする。
      const psi = 2 * Math.PI * i / BRANCHES + (depth % 2) * Math.PI / BRANCHES;
      const side = along(scale(p, Math.cos(psi)), q, Math.sin(psi));
      const bent = along(scale(axis, Math.cos(SPREAD)), side, Math.sin(SPREAD));
      const dir = depth === 0 ? bent : normalize(along(bent, up, LEAN * (1 - bent.y)));
      grow(depth + 1, [...path, i], index, branch.tip, dir, perpendicular(dir, side));
    }
  };
  grow(0, [], -1, vec(0, PLINTH.h, 0), up, vec(0, 0, 1));
  return branches;
}

export const TREE: readonly Branch[] = buildTree();

/** 枝の軸上で base から s の位置の太さ (先へ行くほど細く、子の付け根の太さにつながる) */
export function branchRadius(b: Branch, s: number): number {
  return b.radius * RATIO ** (s / b.length);
}

export interface Plate {
  readonly index: number;
  readonly branch: Branch;
  /** 枝の中での番号 (0..8, 下から) */
  readonly k: number;
  readonly midi: number;
  readonly frequency: number;
  readonly length: number;
  readonly width: number;
  /** 板の長さ方向 (枝から外向き)・幅の方向・面の法線 (枝の先の向き) */
  readonly radial: Vec3;
  readonly tangent: Vec3;
  readonly normal: Vec3;
  /** 板の中心 (厚さの中央) */
  readonly center: Vec3;
  /** 槌の回転軸と、打った瞬間の頭の中心 */
  readonly pivot: Vec3;
  readonly contact: Vec3;
  readonly reach: number;
  readonly headRadius: number;
}

function buildPlates(): Plate[] {
  const plates: Plate[] = [];
  for (const branch of TREE) {
    for (let k = 0; k < SCALE.length; k++) {
      const midi = ROOT_MIDI + 12 * branch.depth + SCALE[k];
      const frequency = midiToFrequency(midi);
      const len = barLength(frequency);
      const s = branch.length * (PLATE_FROM + (PLATE_TO - PLATE_FROM) * k / (SCALE.length - 1));
      // 幹は葉と同じ黄金角で一周させる。枝では、兄弟の枝のある内側を避けて外側の半周に並べ、
      // 隣り合う板どうしは向きを大きく変える (5 つ飛びの順)。
      const phi = branch.depth === 0
        ? k * GOLDEN
        : OUTER * (((k * 5) % SCALE.length) / (SCALE.length - 1) - 0.5);
      const radial = along(scale(branch.p, Math.cos(phi)), branch.q, Math.sin(phi));
      // 板の面は枝の軸から TILT だけ横へ傾ける (葉が光を受けるように、どの向きから見ても面が見える)
      const side = cross(branch.axis, radial);
      const normal = along(scale(branch.axis, Math.cos(TILT)), side, Math.sin(TILT));
      const tangent = cross(normal, radial);
      const axisPoint = along(branch.base, branch.axis, s);
      const stalk = branchRadius(branch, s) + 0.035 * branch.scale;
      const center = along(axisPoint, radial, stalk + len / 2);
      const headRadius = 0.032 * branch.scale;
      const lift = THICKNESS / 2 + headRadius;
      const pivot = along(axisPoint, radial, branchRadius(branch, s) + 0.012 * branch.scale, normal, lift);
      const contact = along(center, normal, lift);
      plates.push({
        index: plates.length, branch, k, midi, frequency, length: len, width: len * WIDTH_RATIO,
        radial, tangent, normal, center, pivot, contact, reach: length(sub(contact, pivot)), headRadius,
      });
    }
  }
  return plates;
}

export const PLATES: readonly Plate[] = buildPlates();

export function plateOf(path: readonly number[], k: number): Plate {
  const branch = TREE.find((b) => b.path.length === path.length && b.path.every((v, i) => v === path[i]));
  if (!branch) throw new Error(`No branch ${path.join('.')}`);
  return PLATES[branch.index * SCALE.length + k];
}

/** 槌の頭の中心。phi は板から離れる向きに測った振り上げ角 */
export function hammerHead(plate: Plate, phi: number): Vec3 {
  return along(plate.pivot, plate.radial, plate.reach * Math.cos(phi), plate.normal, plate.reach * Math.sin(phi));
}

/**
 * 声部の音を、その声部の大枝のどの板で打つか。
 * 音域で深さ (オクターブ) が決まり、同じ深さに枝が何本もあるときは、2 小節 (低音の一巡) ごとに
 * 隣の枝へ移る: 2 小節目の番号を 3 進数で数えるように、子 → 孫の順に送る。
 * 同じ枝の中では音階の位置で板が決まる。D は 1 段上の枝の一番下の板で打つ (最上段の D6 だけは最上段の板)。
 */
export function placeProgramNote(note: ProgramNote): { path: number[]; k: number } {
  const above = note.midi - ROOT_MIDI;
  const depth = Math.min(DEPTHS - 1, Math.floor(above / 12));
  const offset = above - 12 * depth;
  const k = SCALE.indexOf(offset as (typeof SCALE)[number]);
  if (depth < 1 || k < 0) throw new Error(`No plate for ${note.midi}`);
  const cycle = Math.floor(note.at / (2 * STEPS_PER_BAR)) % (BRANCHES * BRANCHES);
  const path = depth === 1 ? [] : depth === 2 ? [Math.floor(cycle / BRANCHES)] : [Math.floor(cycle / BRANCHES), cycle % BRANCHES];
  return { path, k };
}

/** 胴の溝 (トラック): 声部の大枝の中での枝の番号と板。3 本の大枝に共通 */
export interface Track {
  readonly index: number;
  readonly path: readonly number[];
  readonly k: number;
}

function buildTracks(): Track[] {
  const keys = new Map<string, { path: number[]; k: number }>();
  for (const note of PROGRAM_NOTES) {
    const place = placeProgramNote(note);
    keys.set(`${place.path.length}:${place.path.join('.')}:${place.k}`, place);
  }
  return [...keys.values()]
    .sort((a, b) => a.path.length - b.path.length || a.path.join('.').localeCompare(b.path.join('.')) || a.k - b.k)
    .map((t, index) => ({ index, ...t }));
}

export const TRACKS: readonly Track[] = buildTracks();

export function trackOf(note: ProgramNote): Track {
  const place = placeProgramNote(note);
  const track = TRACKS.find((t) => t.k === place.k && t.path.length === place.path.length &&
    t.path.every((v, i) => v === place.path[i]));
  if (!track) throw new Error('No track');
  return track;
}

/** 声部 voice の大枝で、トラックが打つ板 */
export const trackPlate = (voice: number, track: Track) => plateOf([voice, ...track.path], track.k);

/** 低音: 幹の板 (D2..D3) を、2 小節で 1 回転する低音の輪が打つ */
export const GROUND_PLATES = [...new Set(GROUND)].sort((a, b) => a - b);
export const groundPlate = (midi: number) => plateOf([], SCALE.indexOf((midi - ROOT_MIDI) as (typeof SCALE)[number]));

/**
 * 胴 (ドラム): 台座の中で x 軸のまわりに回る真鍮の円筒。1 小節で BAR_ANGLE だけ回り、
 * 曲全体で 1 回転に届かないので同じピンが同じ読み取り列に二度来ない。
 * 3 列の読み取り (鍵盤) は 2 小節ぶんずつ離れて並び、同じピンを順に読む。
 */
export const BAR_ANGLE = 2 * Math.PI / 64;
export const DRUM = {
  y: 0.47,
  z: 0.1,
  radius: 0.24,
  trackStep: 0.0072,
  /** 最初の読み取り列の位置 (胴の断面で +z 側から上へ測った角度) */
  reader0: 0.5,
  pinHeight: 0.006,
};
export const readerAngle = (voice: number) => DRUM.reader0 + voice * 2 * BAR_ANGLE;
export const trackX = (track: number) => (track - (TRACKS.length - 1) / 2) * DRUM.trackStep;
export const DRUM_LENGTH = TRACKS.length * DRUM.trackStep + 0.04;

/**
 * 低音の輪: 台座の左の面の外で、胴と平行な軸で回る短い円筒。胴から 32 倍に増速 (2 小節で 1 回転)。
 * 6 本の溝 (幹の 6 枚の板) が軸の向きに並び、上の 1 列の鍵が読む。増速の歯車は台座の中。
 */
export const GROUND_RATIO = 32;
export const WHEEL = { x: -PLINTH.w / 2 - 0.1, y: 0.56, z: 0.08, radius: 0.13, reader: 0.6, trackStep: 0.024 };
export const wheelTrackX = (i: number) => WHEEL.x - (i - (GROUND_PLATES.length - 1) / 2) * WHEEL.trackStep;

/** 錘: 台座の右のガラスの筒の中を下りる。曲全体で WEIGHT.drop だけ下がり、綱は筒の上の滑車を回って台座へ入る */
export const WEIGHT = { x: 0.98, z: -0.22, top: 1.95, drop: 1.3, radius: 0.065, height: 0.22, column: 2.36 };
