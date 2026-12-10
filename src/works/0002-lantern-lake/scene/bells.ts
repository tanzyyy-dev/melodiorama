import { Color, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, Vector3 } from 'three';
import { lastIndexAtOrBefore, type NoteEvent } from '../../../core/timeline/types';
import type { Choreography } from '../choreography';
import { envelope } from '../instrument';
import { bellPosition, melodyRegister } from '../layout';
import type { GlowLayer } from './glow';

/** 鈴の光の色 (低い音ほど青く、高い音ほど白い) */
export function bellColor(register: number, out = new Color()): Color {
  return out.setRGB(0.55 + 0.35 * register, 0.75 + 0.2 * register, 1.0);
}

interface Bell {
  mesh: Mesh;
  mat: MeshStandardMaterial;
  pos: Vector3;
  size: number;
  color: Color;
  notes: NoteEvent[];
  times: number[];
}

/**
 * 星の鈴: 旋律の音高ごとに 1 つ、湖の上の螺旋に浮かぶガラスの星。
 * 半音上がるごとに 1/19 周回り、0.13 だけ高くなるので、螺旋をたどると音階になる。
 * 光の精が触れると輝き、響きの長さだけ光が残る。鳴らされた勢いでゆっくり回る。
 */
export class Bells {
  readonly group = new Group();
  private readonly geo = new OctahedronGeometry(1, 0);
  private readonly items: Bell[] = [];

  constructor(choreo: Choreography) {
    const midis = [...new Set(choreo.melody.map((n) => n.midi))].sort((a, b) => a - b);
    for (const midi of midis) {
      const notes = choreo.melody.filter((n) => n.midi === midi);
      const reg = melodyRegister(midi);
      const color = bellColor(reg);
      const mat = new MeshStandardMaterial({
        color: new Color(0.7, 0.8, 0.95),
        roughness: 0.15,
        metalness: 0.3,
        emissive: color.clone(),
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.85,
      });
      const size = 0.075 - 0.02 * reg;
      const mesh = new Mesh(this.geo, mat);
      mesh.scale.set(size, size * 1.7, size);
      const pos = bellPosition(midi);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.items.push({ mesh, mat, pos, size, color, notes, times: notes.map((n) => n.time) });
    }
  }

  update(t: number, idle: number, glow: GlowLayer): void {
    for (const b of this.items) {
      const i = lastIndexAtOrBefore(b.times, t);
      let level = 0;
      // 回転: 鳴らされるたびに勢いがつき、響きとともに収まる (鳴らされた分だけ回る)
      let spin = 0;
      for (let k = 0; k <= i; k++) {
        const age = t - b.notes[k].time;
        spin += b.notes[k].velocity * 2.4 * (1 - Math.exp(-age / 1.6));
        if (k >= i - 1) level = Math.max(level, envelope(b.notes[k], t));
      }
      b.mesh.rotation.y = spin;
      // 触れた瞬間に一度ふくらむ
      const age = i >= 0 ? t - b.times[i] : Infinity;
      const pop = age < 0.6 ? Math.sin((Math.PI * age) / 0.6) * 0.35 * b.notes[i].velocity : 0;
      b.mesh.scale.set(b.size * (1 + pop), b.size * 1.7 * (1 + pop), b.size * (1 + pop));
      b.mat.emissiveIntensity = idle * 0.7 + level * 3;
      const k = idle * 0.22 + level * 2.2 + pop * 3;
      glow.add(b.pos, b.color.r * k, b.color.g * k, b.color.b * k, 0.3 + 0.5 * level + pop);
    }
  }

  dispose(): void {
    this.geo.dispose();
    for (const b of this.items) b.mat.dispose();
  }
}
