import {
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lastIndexAtOrBefore, type NoteEvent } from '../../../core/timeline/types';
import type { Choreography } from '../choreography';
import { envelope } from '../instrument';
import type { GlowLayer } from './glow';

/** 灯の色 (低い音ほど赤みの強い橙、高い音ほど金色) */
export function lanternColor(register: number, out = new Color()): Color {
  return out.setRGB(1.0, 0.5 + 0.2 * register, 0.2 + 0.12 * register);
}

/** 蓮の花の形の灯籠 (外側 8 枚・内側 8 枚の花びら) */
function lotusGeometry(): BufferGeometry {
  const layer = (scale: number, height: number, twist: number) => {
    const profile = [
      [0.0, 0.0],
      [0.32, 0.015],
      [0.62, 0.1],
      [0.86, 0.3],
      [1.0, 0.56],
    ].map(([r, y]) => new Vector2(r * scale, y * height));
    const g = new LatheGeometry(profile, 64);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x) + twist;
      const petal = Math.pow(Math.abs(Math.cos(4 * a)), 0.7);
      const v = y / (0.56 * height);
      const k = 0.8 + 0.2 * petal;
      p.setXYZ(i, x * k, y + v * v * 0.3 * height * petal, z * k);
    }
    g.computeVertexNormals();
    return g;
  };
  const merged = mergeGeometries([layer(1, 1, 0), layer(0.62, 1.25, Math.PI / 8)]);
  if (!merged) throw new Error('Failed to build the lotus geometry');
  return merged;
}

interface Lantern {
  midi: number;
  group: Group;
  mat: MeshStandardMaterial;
  base: Vector3;
  size: number;
  color: Color;
  notes: NoteEvent[];
  times: number[];
  level: number;
}

export class Lanterns {
  readonly group = new Group();
  private readonly lotus = lotusGeometry();
  private readonly pad = new CircleGeometry(1, 28, 0.35, Math.PI * 2 - 0.35);
  private readonly padMat = new MeshStandardMaterial({ color: 0x0d2a26, roughness: 0.75, metalness: 0.0 });
  private readonly items: Lantern[] = [];
  private readonly tmp = new Vector3();

  constructor(private readonly choreo: Choreography) {
    this.pad.rotateX(-Math.PI / 2);
    const lay = choreo.lanterns;
    for (const midi of lay.midis) {
      const notes = choreo.chords.filter((n) => n.midi === midi);
      const reg = lay.register(midi);
      const color = lanternColor(reg);
      const mat = new MeshStandardMaterial({
        color: new Color(1.0, 0.86, 0.9),
        roughness: 0.45,
        metalness: 0.0,
        side: DoubleSide,
        emissive: color.clone(),
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.94,
      });
      const size = lay.size(midi);
      const group = new Group();
      const body = new Mesh(this.lotus, mat);
      body.scale.setScalar(size);
      group.add(body);
      const pad = new Mesh(this.pad, this.padMat);
      pad.scale.setScalar(size * 1.55);
      pad.position.y = 0.004;
      pad.rotation.y = lay.angle(midi) * 1.7;
      group.add(pad);
      const base = lay.position(midi);
      group.position.copy(base);
      this.group.add(group);
      this.items.push({ midi, group, mat, base, size, color, notes, times: notes.map((n) => n.time), level: 0 });
    }
  }

  /** 灯の強さの合計 (湖面の暖色の映り込みに使う) */
  totalLevel = 0;

  update(t: number, idle: number, glow: GlowLayer): void {
    this.totalLevel = 0;
    for (const it of this.items) {
      // 響いている音 (最大 2 つ前まで) の明るさ
      const i = lastIndexAtOrBefore(it.times, t);
      let level = 0;
      for (let k = i; k >= 0 && k >= i - 1; k--) level = Math.max(level, envelope(it.notes[k], t));
      it.level = level;
      this.totalLevel += level;
      // 波紋に揺られて浮き沈みし、灯ると少し浮かぶ
      const h = this.choreo.waterHeight(it.base.x, it.base.z, t);
      const y = h * 1.4 + 0.05 * level * it.size * 5;
      it.group.position.set(it.base.x, y, it.base.z);
      it.group.rotation.z = h * 2.2;
      it.mat.emissiveIntensity = idle * 0.16 + level * 2.4;

      // 花の中の灯
      const p = this.tmp.set(it.base.x, y + it.size * 0.45, it.base.z);
      const k = idle * 0.03 + level * 2.6;
      glow.add(p, it.color.r * k, it.color.g * k, it.color.b * k, it.size * (3.2 + 3 * level));
    }
  }

  dispose(): void {
    this.lotus.dispose();
    this.pad.dispose();
    this.padMat.dispose();
    for (const it of this.items) it.mat.dispose();
  }
}
