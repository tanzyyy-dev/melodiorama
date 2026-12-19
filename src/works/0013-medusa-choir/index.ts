import { Mesh, PerspectiveCamera, Points, Scene } from 'three';
import { smoothstep } from '../../core/math';
import { fitDistance, landscapeness, splineAt } from '../../core/render/framing';
import type { WorkModule } from '../../core/work';
import { createCues, renderSampleBank } from './instrument';
import { layout, size, voiceMotion } from './motion';
import { buildScore } from './score';
import { ocean, shoal } from './sea';

export const meta = {
  id: '0013',
  title: 'Medusa Choir',
  piece: 'Prelude in E minor, Op. 28 No. 4',
  composer: 'Frédéric Chopin',
  pieceNote: '24 Preludes (1838–39)',
  tagline: 'Seven voices below the tide.',
  startAction: 'wake the choir',
};

const work: WorkModule = {
  meta,
  create(ctx) {
    const scene = new Scene();
    const camera = new PerspectiveCamera(41, 1, 0.1, 80);
    const score = buildScore();
    const shots = [0, 5, 12, 13, 17, 21, 24, 26].map((bar) => score.time(bar));
    ocean(scene);
    const singers = shoal(scene).map((s, i) => ({ ...s, at: voiceMotion(score.notes, i) }));
    let quality = ctx.quality;
    let bank: Awaited<ReturnType<typeof renderSampleBank>> | undefined;
    return {
      meta, scene, camera,
      startTime: -4,
      creditsTime: score.end + 1.65,
      endTime: score.end + 5,
      bloom: { threshold: 0.79, radius: 0.45, strength: 0.42 },
      async prepareAudio() { bank = await renderSampleBank(score.notes); },
      createCues(engine) {
        if (!bank) throw new Error('Prepare the choir first');
        return createCues(engine, bank, score.notes);
      },
      update({ t, viewport: { aspect }, reducedMotion }) {
        const wide = landscapeness(aspect);
        const close = smoothstep(score.end, score.end + 3, t);
        const yaw = reducedMotion ? 0 : splineAt(shots, [0, .22, -.14, -.18, -.08, .19, .07, 0], t);
        const focus = reducedMotion ? 0 : splineAt(shots, [0, .24, .53, .42, .27, .14, -.25, 0], t);
        camera.aspect = aspect;
        const d = fitDistance({ width: 5.35 + 3.6 * wide, height: 7.58 - 0.48 * wide, depth: 0.66,
          aspect, fovDeg: camera.fov }) * (1 - 0.10 * focus);
        camera.position.set(Math.sin(yaw) * d, -0.5 + focus, Math.cos(yaw) * d);
        camera.lookAt(0, -0.24 + focus, 0);
        camera.updateProjectionMatrix();
        singers.forEach(({ group, at, update }, voice) => {
          const state = at(t);
          const { x, y, z } = layout(voice, wide);
          const distance = voice > 3 ? (1 - state.wake) : 0;
          group.position.set(x, y + state.height - distance * 0.46, z - distance * 1.3 - close * 0.65);
          group.rotation.z = 0.12 * x - 0.13 * Math.sin(state.pitch * 0.27);
          group.rotation.x = -0.19;
          group.scale.setScalar(size[voice] * (1 - 0.24 * distance));
          update(state, quality.bloom ? 1 : 1.16);
        });
      },
      setQuality(q) { quality = q; },
      dispose() {
        const resources = new Set<{ dispose(): void }>();
        scene.traverse((o) => {
          if (o instanceof Mesh || o instanceof Points) {
            resources.add(o.geometry);
            resources.add(o.material);
          }
        });
        for (const r of resources) r.dispose();
      },
    };
  },
};

export default work;
