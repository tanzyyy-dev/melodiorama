import {
  AdditiveBlending,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SphereGeometry,
  type BufferGeometry,
  type Texture,
} from 'three';
import { smoothstep } from '../../core/math';
import type { WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { createCues, renderSampleBank } from './instrument';
import { koi } from './koi';
import { dial, dot, paint, petal, rose, sea } from './lacquer';
import { bead, exchange, orbit, pearl, performer } from './motion';
import { buildScore } from './score';

export const meta: WorkMeta = {
  id: '0012',
  title: 'Tideclock',
  piece: 'Invention in C major, BWV 772',
  composer: 'Johann Sebastian Bach',
  pieceNote: 'Two-Part Inventions (1723)',
  tagline: 'Two koi, one melody, half a bar apart.',
  startAction: 'wake the tide',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 120);
  const plate = new Group();
  scene.add(plate);
  const square = new PlaneGeometry();
  function layer(parent: Group | Scene, map: Texture, size: number, z: number) {
    const mesh = new Mesh(square, new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    mesh.position.z = z;
    mesh.scale.setScalar(size);
    mesh.renderOrder = z;
    parent.add(mesh);
    return mesh;
  }
  layer(scene, sea(), 36, -2);
  const wheel = layer(plate, dial(), 10, -0.6);
  const hub = layer(plate, rose(), 3.84, -0.3);
  const enamel = petal();
  const petals = Array.from({ length: 22 }, (_, i) => {
    const axis = new Group();
    plate.add(axis);
    const leaf = layer(axis, enamel, 1, -0.45);
    const start = score.bar(i + 1);
    return (t: number, angle: number, end: number) => {
      const opened = smoothstep(start, start + 0.86, t) * (1 - end);
      axis.rotation.z = angle - (i * Math.PI) / 11;
      leaf.scale.set(0.405, 1.24 * opened, 1);
      leaf.position.y = 1.04 + 0.62 * opened;
      leaf.visible = opened > 0;
    };
  });
  const halo = paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.24, '#ffffff88');
    g.addColorStop(1, '#ffffff00');
    dot(c, 64, 64, 64, g);
  });
  const sphere = new SphereGeometry(bead, 16, 12);
  const circle = new RingGeometry(0.98, 1, 96);
  const voices = [0, 1].map((voice) => {
    const group = new Group();
    plate.add(group);
    const color = voice ? 0x48faff : 0xff8a39;
    const fish = koi(!!voice);
    group.add(fish.group);
    const notes = score.notes.filter((n) => n.voice === voice);
    const state = performer(notes);
    const light = layer(group, halo, 2, 0.88);
    light.material.blending = AdditiveBlending;
    light.material.color.set(color);
    light.position.x = orbit;
    const pool = Array.from({ length: 16 }, () => {
      const ball = new Mesh(sphere, new MeshBasicMaterial({ color: voice ? 0xdbffff : 0xffefbc }));
      const glow = layer(group, halo, 1, 0.35);
      glow.material.blending = AdditiveBlending;
      glow.material.color.set(color);
      const ring = new Mesh(circle, new MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
      ring.position.set(orbit, bead, 0.91);
      ring.renderOrder = 1;
      group.add(ball, ring);
      return { ball, glow, ring };
    });
    return (t: number, phase: number, reduced: boolean) => {
      group.rotation.z = Math.PI * voice + (reduced ? 0 : exchange(t, score.bar));
      const { pulse, retreat } = state(t);
      fish.update(phase + voice * 1.9, pulse, retreat);
      light.material.opacity = 0.84 * pulse;
      let count = 0;
      for (const n of notes) {
        const age = t - n.time;
        if (age > 1) continue;
        if (age < -1.45) break;
        const { ball, glow, ring } = pool[count++];
        ring.visible = age >= 0;
        ball.visible = glow.visible = age <= 0;
        if (age <= 0) {
          const { x, y } = pearl(n, t);
          const size = smoothstep(-1.45, -1, age);
          ball.position.set(x, y, 0.22);
          ball.scale.setScalar(size);
          glow.position.set(x, y, 0.35);
          glow.scale.setScalar(0.86 * size);
        }
        if (age >= 0) {
          ring.scale.setScalar(bead + (reduced ? 0.6 : 1.65) * age);
          ring.material.opacity = (1 - age) ** 2;
        }
      }
      for (let i = count; i < pool.length; i++) {
        const { ball, glow, ring } = pool[i];
        ball.visible = glow.visible = ring.visible = false;
      }
      return pulse;
    };
  });
  let bank: ReturnType<typeof renderSampleBank> | undefined;
  let quality = ctx.quality;
  return {
    meta,
    scene,
    camera,
    startTime: -3.5,
    creditsTime: score.final + 5,
    endTime: score.final + 10,
    bloom: { strength: 0.35, radius: 0.4, threshold: 0.88 },
    async prepareAudio() {
      bank = renderSampleBank(score.notes);
    },
    createCues(engine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, score.notes, score.bar, ctx.reducedMotion);
    },
    update({ t, viewport, reducedMotion }) {
      const { aspect } = viewport;
      const close = smoothstep(score.final, score.final + 5, t);
      const open = smoothstep(-3.5, 0, t);
      const travel =
        Math.min(t, score.final) + 3.5 + 2.5 * (1 - (1 - Math.min(1, Math.max(0, t - score.final) / 5)) ** 2);
      const turn = reducedMotion ? 0 : travel * 0.043;
      const focus = reducedMotion ? 0 : open * (1 - close);
      const arc = Math.sin((t - score.bar(7)) * 0.21);
      const span = 10.2 - focus * (1.15 + 0.63 * arc);
      camera.aspect = aspect;
      camera.position.z = span / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, aspect));
      camera.updateProjectionMatrix();
      plate.rotation.set(0.21 * focus * arc, 0.24 * focus * Math.cos(turn * 3), 0.24 * focus * Math.sin(turn * 4));
      wheel.rotation.z = turn;
      hub.rotation.z = -turn * 4;
      for (const leaf of petals) leaf(t, turn, close);
      const phase = travel * (reducedMotion ? 1 : 2.85);
      const response = voices[0](t, phase, reducedMotion) + voices[1](t, phase, reducedMotion);
      hub.scale.setScalar(3.84 + 0.13 * response);
      wheel.material.opacity = 0.68 + 0.32 * open - 0.18 * close;
      hub.material.color.setScalar(quality.bloom ? 1 : 1.12);
    },
    setQuality(q) {
      quality = q;
    },
    dispose() {
      const meshes = new Set<Mesh<BufferGeometry, MeshBasicMaterial>>();
      scene.traverse((o) => {
        if (o instanceof Mesh) meshes.add(o);
      });
      for (const g of new Set([...meshes].map((m) => m.geometry))) g.dispose();
      const materials = new Set([...meshes].map((m) => m.material));
      for (const map of new Set([...materials].map((m) => m.map))) map?.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
