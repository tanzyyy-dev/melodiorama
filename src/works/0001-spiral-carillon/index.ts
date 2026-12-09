import { Color, DirectionalLight, HemisphereLight, PointLight, Scene, SpotLight } from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig, type Shot } from './camera';
import { START_TIME, buildChoreography } from './choreography';
import { createCues, renderSampleBank, type SampleBank } from './instrument';
import { buildPreludeScore } from './score';
import { Floor, Sky } from './scene/atmosphere';
import { Balls } from './scene/balls';
import { createNightEnvironment } from './scene/environment';
import { LAMP_Y, Lift } from './scene/lift';
import { createMaterials } from './scene/materials';
import { KEY_ANGLE, Tower } from './scene/tower';

export const meta: WorkMeta = {
  id: '0001',
  title: 'Spiral Carillon',
  piece: 'Prelude in C major, BWV 846',
  composer: 'Johann Sebastian Bach',
  pieceNote: 'The Well-Tempered Clavier, Book I (1722)',
  tagline: 'A tower of chimes, waiting to be wound.',
};


function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildPreludeScore();
  const notes = score.timeline.notes;
  const last = score.timeline.lastNoteTime;
  const choreo = buildChoreography(notes);
  const bar = (n: number) => score.timeOf(n, 0);

  const scene = new Scene();
  scene.background = new Color(0x05060b);
  const mats = createMaterials();

  // 金属の映り込み用の環境光 (外部 HDR 画像を使わず手続き的に生成)
  const envTarget = createNightEnvironment(ctx.renderer);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 1.0;

  const sky = new Sky();
  scene.add(sky.group);
  const floor = new Floor();
  scene.add(floor.mesh);
  const tower = new Tower(mats, notes, choreo.releasesByMidi, choreo.refillsByMidi);
  scene.add(tower.group);
  const lift = new Lift(mats);
  scene.add(lift.group);
  const balls = new Balls(choreo, mats.steel);
  scene.add(balls.mesh);

  // 照明: 部屋の照明 (開始とともに明るくなる) と、装置の頂上のランプだけ。部品が自ら光ることはない
  const hemi = new HemisphereLight(0x6f7fb8, 0x2a1a10, 0.6);
  scene.add(hemi);
  const key = new SpotLight(0xffe0b5, 90, 0, 0.55, 0.75, 2);
  key.position.set(Math.cos(KEY_ANGLE + 0.6) * 6.5, 10.5, Math.sin(KEY_ANGLE + 0.6) * 6.5);
  key.target.position.set(0, 2.8, 0);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const rim = new DirectionalLight(0x8fb0ff, 1.4);
  rim.position.set(-4, 6, -6);
  scene.add(rim);
  const lampLight = new PointLight(0xffc27a, 5, 0, 2);
  lampLight.position.set(0, LAMP_Y, 0);
  scene.add(lampLight);

  const K = KEY_ANGLE;
  const shots: Shot[] = [
    { at: START_TIME - 0.5, az: K - 0.25, el: 0.05, dist: 1.25, follow: 0 },
    { at: -2.0, az: K - 0.05, el: 0.1, dist: 1.1, follow: 0.3 },
    { at: bar(1), az: K + 0.15, el: 0.15, dist: 0.95, follow: 0.85 },
    { at: bar(5), az: K + 0.75, el: 0.24, dist: 0.95, follow: 0.85 },
    { at: bar(9), az: K + 1.3, el: 0.12, dist: 0.9, follow: 0.9 },
    { at: bar(12), az: K + 1.85, el: 0.32, dist: 1.08, follow: 0.7 },
    { at: bar(16), az: K + 2.35, el: 0.18, dist: 1.0, follow: 0.85 },
    // 補充の様子: 上から輪と管の口を見下ろす
    { at: bar(20), az: K + 2.8, el: 0.55, dist: 0.95, follow: 0.2 },
    // 属音保続: 低い位置から、低音のバーと漏斗を転がる球
    { at: bar(24), az: K + 3.2, el: 0.04, dist: 0.95, follow: 0.6 },
    { at: bar(28), az: K + 3.55, el: 0.14, dist: 1.0, follow: 0.6 },
    { at: bar(32), az: K + 3.95, el: 0.24, dist: 1.0, follow: 0.8 },
    { at: bar(35), az: K + 4.3, el: 0.3, dist: 1.1, follow: 0.5 },
    // 終わり: ゼンマイがほどけて装置が止まっていく全体
    { at: last + 4, az: K + 4.65, el: 0.2, dist: 1.2, follow: 0 },
    { at: last + 11, az: K + 4.9, el: 0.16, dist: 1.25, follow: 0 },
  ];
  const rig = new CameraRig(shots, notes);

  let bank: SampleBank | null = null;

  const applyQuality = (q: QualityProfile) => {
    key.castShadow = q.shadows;
  };
  applyQuality(ctx.quality);

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.55, radius: 0.5, threshold: 0.85 },
    startTime: START_TIME,
    creditsTime: last + 5,
    endTime: last + 10,

    async prepareAudio() {
      bank = await renderSampleBank(notes.map((n) => n.midi));
    },

    createCues(engine: AudioEngine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, notes);
    },

    update(frame: FrameState) {
      const { t, viewport, reducedMotion } = frame;
      // 部屋の照明: 待機中は薄暗く、ゼンマイを巻くと明るくなり、終わると少し落とす
      const level = smoothstep(-3.2, -0.8, t) * (1 - 0.45 * smoothstep(last + 5, last + 10, t));
      const lit = 0.28 + 0.72 * level;

      rig.update(t, viewport.aspect, reducedMotion);

      hemi.intensity = 0.6 * lit;
      key.intensity = 90 * lit;
      rim.intensity = 1.4 * lit;

      tower.setKeyTurn(choreo.keyAngle(t));
      tower.update(t);
      balls.update(t);
      lift.update(choreo.phase(t));

      const pr = viewport.pixelRatio;
      sky.update(frame.ambientTime, lit, pr);
    },

    setQuality(q: QualityProfile) {
      applyQuality(q);
    },

    dispose() {
      tower.dispose();
      lift.dispose();
      balls.dispose();
      sky.dispose();
      floor.dispose();
      envTarget.dispose();
      for (const m of Object.values(mats)) m.dispose();
      key.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;

