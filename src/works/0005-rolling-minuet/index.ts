import { Color, DirectionalLight, HemisphereLight, Scene, SpotLight } from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig } from './camera';
import { START_TIME, buildChoreography } from './choreography';
import { TAIL_SECONDS, createCues, renderSampleBank, type SampleBank } from './instrument';
import { buildLayout } from './layout';
import { buildParts } from './parts';
import { Balls } from './scene/balls';
import { Lift } from './scene/lift';
import { Machine } from './scene/machine';
import { createMaterials } from './scene/materials';
import { Room, createWorkshopEnvironment } from './scene/room';
import { buildMinuetScore } from './score';

export const meta: WorkMeta = {
  id: '0005',
  title: 'Rolling Minuet',
  piece: 'Minuet in G major, BWV Anh. 114',
  composer: 'Christian Petzold (attr.)',
  pieceNote: 'Notebook for Anna Magdalena Bach (1725)',
  tagline: 'Sixteen steel balls, one phrase each.',
  startAction: 'start the lift',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildMinuetScore();
  const notes = score.timeline.notes;
  const layout = buildLayout(notes);
  const choreo = buildChoreography(notes, layout);
  const lastStrike = choreo.strikes[choreo.strikes.length - 1].time;
  const endTime = Math.max(choreo.endTime, lastStrike + TAIL_SECONDS + 1);

  const scene = new Scene();
  scene.background = new Color(0x0b0807);
  const mats = createMaterials();
  const envTarget = createWorkshopEnvironment(ctx.renderer);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.9;

  const room = new Room();
  scene.add(room.floor, room.backdrop);
  const parts = buildParts(layout);
  const machine = new Machine(layout, parts, choreo, mats);
  scene.add(machine.group);
  const lift = new Lift(mats);
  scene.add(lift.group);
  const balls = new Balls(choreo, mats.steel);
  scene.add(balls.mesh);

  // 照明: 工房の高窓からの夕方の光 (影を落とす) と、部屋の明かり。部品が自ら光ることはない
  const hemi = new HemisphereLight(0xffe6c8, 0x2a1c12, 1.5);
  scene.add(hemi);
  const key = new SpotLight(0xffd7a0, 220, 0, 0.5, 0.6, 2);
  key.position.set(5.5, 9, 4);
  key.target.position.set(0, 2, 0);
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.015;
  scene.add(key, key.target);
  const fill = new DirectionalLight(0xa9c4ff, 0.9);
  fill.position.set(-5, 4, -3);
  scene.add(fill);

  const rig = new CameraRig(layout, choreo, START_TIME, lastStrike);
  let bank: SampleBank | null = null;

  const applyQuality = (q: QualityProfile) => {
    key.castShadow = q.shadows;
  };
  applyQuality(ctx.quality);

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.35, radius: 0.4, threshold: 0.9 },
    startTime: START_TIME,
    creditsTime: lastStrike + 5,
    endTime,

    async prepareAudio() {
      bank = await renderSampleBank(choreo.strikes);
    },

    createCues(engine: AudioEngine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, choreo.strikes);
    },

    update(frame: FrameState) {
      const { t, viewport, reducedMotion } = frame;
      // 部屋の明かり: 待機中は薄暗く、リフトが動き出すと明るくなり、終わると少し落とす
      const level = smoothstep(START_TIME + 0.3, -1.5, t) * (1 - 0.4 * smoothstep(lastStrike + 4, endTime, t));
      const lit = 0.3 + 0.7 * level;
      hemi.intensity = 1.5 * lit;
      key.intensity = 220 * lit;
      fill.intensity = 0.9 * lit;
      room.update(lit);

      rig.update(t, viewport.aspect, reducedMotion);
      machine.update(t);
      balls.update(t);
      lift.update(choreo.phase(t));
    },

    setQuality(q: QualityProfile) {
      applyQuality(q);
    },

    dispose() {
      machine.dispose();
      lift.dispose();
      balls.dispose();
      room.dispose();
      envTarget.dispose();
      for (const m of Object.values(mats)) m.dispose();
      key.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
