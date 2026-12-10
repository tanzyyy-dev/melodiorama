import { Matrix4, Quaternion, Vector3 } from 'three';
import type { NoteEvent } from '../../core/timeline/types';

const DIVISIONS = 5;
export const CORE_RADIUS = 1.78;
export const TILE_EDGE = CORE_RADIUS * Math.SQRT2 / DIVISIONS;

export interface Facet {
  readonly id: number;
  readonly face: number;
  readonly center: Vector3;
  readonly normal: Vector3;
  readonly spread: Vector3;
  readonly orientation: Quaternion;
  readonly spin: number;
  readonly midi: number | undefined;
}

export function buildLayout(notes: readonly NoteEvent[]) {
  const panels: Facet[] = [];
  for (const z of [1, -1]) for (const y of [-1, 1]) for (const x of [-1, 1]) {
    const vertices = [new Vector3(x * CORE_RADIUS, 0, 0), new Vector3(0, y * CORE_RADIUS, 0),
      new Vector3(0, 0, z * CORE_RADIUS)];
    const face = panels.length / (DIVISIONS ** 2);
    const normal = new Vector3(x, y, z).normalize();
    const center = vertices[0].clone().add(vertices[1]).add(vertices[2]).multiplyScalar(1 / 3);
    const corner = (i: number, j: number) =>
      vertices[0].clone().lerp(vertices[1], i / DIVISIONS).addScaledVector(
        vertices[2].clone().sub(vertices[0]), j / DIVISIONS);
    const add = (a: Vector3, b: Vector3, c: Vector3, spin: number) => {
      const midpoint = a.clone().add(b).add(c).multiplyScalar(1 / 3);
      const base = b.clone().sub(a).normalize();
      if (base.clone().cross(c.clone().sub(a)).dot(normal) < 0) base.negate();
      const rise = normal.clone().cross(base);
      panels.push({
        id: panels.length, face, center: midpoint, normal,
        spread: midpoint.clone().sub(center),
        orientation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(base, rise, normal)),
        spin, midi: undefined,
      });
    };
    for (let i = 0; i < DIVISIONS; i++) for (let j = 0; j < DIVISIONS - i; j++) {
      add(corner(i, j), corner(i + 1, j), corner(i, j + 1), -1);
      if (i + j < DIVISIONS - 1) add(corner(i + 1, j + 1), corner(i, j + 1), corner(i + 1, j), 1);
    }
  }

  // 低音を下、高音を上に置き、同じ高さでは中央に近い面から割り当てる。
  const front = panels.filter((tile) => tile.center.z > 0).sort((a, b) =>
    a.center.y - b.center.y || Math.abs(a.center.x) - Math.abs(b.center.x) || a.id - b.id);
  const pitches = [...new Set(notes.map((note) => note.midi))].sort((a, b) => a - b);
  const pitchAt = new Map(front.filter((_, i) => i > 2 && i < front.length - 3)
    .filter((_, i, tiles) => Math.floor(i * pitches.length / tiles.length) !==
      Math.floor((i - 1) * pitches.length / tiles.length))
    .map((tile, i) => [tile.id, pitches[i]]));

  const facets = panels.map((tile) => ({ ...tile, midi: pitchAt.get(tile.id) }));
  const byPitch = new Map(facets.flatMap((tile) => tile.midi === undefined ? [] : [[tile.midi, tile] as const]));
  const panForPitch = new Map([...byPitch].map(([midi, tile]) => [midi, tile.center.x / CORE_RADIUS]));
  return { facets, byPitch, panForPitch };
}
