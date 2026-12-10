import { Color, DirectionalLight, HemisphereLight, Scene, SpotLight, Vector3 } from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig } from './camera';
import { planDamping } from './damper';
import { TAIL_SECONDS, createCues, renderSampleBank, type SampleBank } from './instrument';
import { HarpBody } from './scene/body';
import { createMaterials } from './scene/materials';
import { Mechanism } from './scene/mechanism';
import { PaperRoll } from './scene/roll';
import { Room, createWorkshopEnvironment } from './scene/room';
import { Strings } from './scene/strings';
import { buildScore } from './score';
import { planShuttles } from './shuttles';
import { Vibrations } from './vibration';

export const meta: WorkMeta = {
  id: '0006',
  title: 'Shuttle Harp',
  piece: 'Für Elise (Bagatelle in A minor), WoO 59',
  composer: 'Ludwig van Beethoven',
  pieceNote: '1810',
  tagline: 'Eight shuttles, sixty-eight strings.',
  startAction: 'feed the paper roll',
};

/** 再生開始の時刻 (前奏: 紙が送られ始め、台車が待機位置から動き出す) */
export const START_TIME = -4;

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const notes = score.notes;
  const lastNote = notes.reduce((m, n) => Math.max(m, n.time), 0);
  const damping = planDamping(score);
  const plan = planShuttles(notes, START_TIME + 0.5, lastNote + 1.2);
  const vib = new Vibrations(plan, damping);
  const look = vib.createLook();
  const endTime = lastNote + TAIL_SECONDS + 2;

  const scene = new Scene();
  scene.background = new Color(0x0b0807);
  const mats = createMaterials();
  const envTarget = createWorkshopEnvironment(ctx.renderer);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.85;

  const room = new Room();
  scene.add(room.floor, room.backdrop);
  const body = new HarpBody(mats);
  scene.add(body.group);
  const mech = new Mechanism(plan, damping, mats);
  scene.add(mech.group);
  const roll = new PaperRoll(plan, START_TIME, lastNote + 0.5, mats);
  scene.add(roll.group);
  const strings = new Strings();
  scene.add(strings.mesh);

  // 照明: 右手前上の窓からの午後の光 (影を落とす) と、部屋の明かり。弦や部品が自ら光ることはない
  const hemi = new HemisphereLight(0xffe6c8, 0x2a1c12, 1.4);
  scene.add(hemi);
  const key = new SpotLight(0xffd9a8, 85, 0, 0.55, 0.6, 2);
  key.position.set(2.2, 3.4, 2.6);
  key.target.position.set(0.45, 0.7, 0);
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.01;
  scene.add(key, key.target);
  const fill = new DirectionalLight(0xd8c8b8, 0.55);
  fill.position.set(-3, 2, -2.5);
  scene.add(fill);
  const keyDir = new Vector3().subVectors(key.position, key.target.position).normalize();

  const rig = new CameraRig(plan, START_TIME, lastNote);
  let bank: SampleBank | null = null;

  const applyQuality = (q: QualityProfile) => {
    key.castShadow = q.shadows;
  };
  applyQuality(ctx.quality);

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.15, radius: 0.35, threshold: 0.95 },
    startTime: START_TIME,
    creditsTime: lastNote + 4,
    endTime,

    async prepareAudio() {
      bank = await renderSampleBank(notes);
    },

    createCues(engine: AudioEngine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, notes, damping);
    },

    update(frame: FrameState) {
      const { t, viewport, reducedMotion } = frame;
      // 部屋の明かり: 待機中は薄暗く、紙が送られ始めると明るくなり、終わると少し落とす
      const level = smoothstep(START_TIME + 0.3, -1.2, t) * (1 - 0.4 * smoothstep(lastNote + 3, endTime, t));
      const lit = 0.32 + 0.68 * level;
      hemi.intensity = 1.4 * lit;
      key.intensity = 85 * lit;
      fill.intensity = 0.55 * lit;
      room.update(lit);

      rig.update(t, viewport.aspect, reducedMotion);
      mech.update(t);
      roll.update(t);
      vib.sample(t, look);
      const cam = rig.camera;
      const pixel = (2 * Math.tan(((cam.fov * Math.PI) / 180) / 2)) / Math.max(1, viewport.height * viewport.pixelRatio);
      strings.setLighting(keyDir, lit);
      strings.update(look, pixel);
    },

    setQuality(q: QualityProfile) {
      applyQuality(q);
    },

    dispose() {
      body.dispose();
      mech.dispose();
      roll.dispose();
      strings.dispose();
      room.dispose();
      envTarget.dispose();
      for (const m of Object.values(mats)) m.dispose();
      key.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
