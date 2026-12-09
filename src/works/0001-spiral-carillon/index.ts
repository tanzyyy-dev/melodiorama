import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PointLight,
  Scene,
  SpotLight,
} from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import type { QualityProfile } from '../../core/render/quality';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig, pendulumProfileAzimuth, type Shot } from './camera';
import { buildChoreography } from './choreography';
import { createCues, renderSampleBank, type SampleBank } from './instrument';
import { EMITTER } from './layout';
import { buildPreludeScore } from './score';
import { Dust, Floor, Sky, Sparks } from './scene/atmosphere';
import { Lattice } from './scene/lattice';
import { Lift } from './scene/lift';
import { Marbles } from './scene/marbles';
import { createNightEnvironment } from './scene/environment';
import { createMaterials } from './scene/materials';
import { Pendulum } from './scene/pendulum';
import { KEY_ANGLE, Tower } from './scene/tower';

export const meta: WorkMeta = {
  id: '0001',
  title: 'Spiral Carillon',
  piece: 'Prelude in C major, BWV 846',
  composer: 'Johann Sebastian Bach',
  pieceNote: 'The Well-Tempered Clavier, Book I (1722)',
  tagline: 'A tower of chimes, waiting to be wound.',
};

const START_TIME = -4.2;

function smoothstep(e0: number, e1: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return u * u * (3 - 2 * u);
}

/** 装置の稼働量 (リフトの回転など) を音楽時刻から求める表 */
function buildMachineTable(from: number, to: number, speed: (t: number) => number) {
  const dt = 0.05;
  const values: number[] = [0];
  for (let t = from; t < to; t += dt) values.push(values[values.length - 1] + speed(t + dt / 2) * dt);
  return (t: number) => {
    const x = (t - from) / dt;
    if (x <= 0) return 0;
    if (x >= values.length - 1) return values[values.length - 1];
    const i = Math.floor(x);
    return values[i] + (values[i + 1] - values[i]) * (x - i);
  };
}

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
  const tower = new Tower(mats, notes);
  scene.add(tower.group);
  const lift = new Lift(mats);
  scene.add(lift.group);
  const marbles = new Marbles(choreo.marbles);
  scene.add(marbles.group);
  const pendulum = choreo.pendulum ? new Pendulum(choreo.pendulum, mats) : null;
  if (pendulum) scene.add(pendulum.group);
  const lattice = new Lattice(choreo.lattice);
  scene.add(lattice.mesh);
  const sparks = new Sparks(
    notes.map((n) => n.time),
    notes.map((n) => n.midi),
    notes.map((n) => n.velocity),
  );
  scene.add(sparks.points);
  const dust = new Dust(ctx.quality.level === 0 ? 90 : 200);
  scene.add(dust.points);

  // 照明
  const hemi = new HemisphereLight(0x6f7fb8, 0x2a1a10, 0.6);
  scene.add(hemi);
  const key = new SpotLight(0xffe0b5, 80, 0, 0.55, 0.75, 2);
  key.position.set(Math.cos(KEY_ANGLE + 0.6) * 5.5, 8.5, Math.sin(KEY_ANGLE + 0.6) * 5.5);
  key.target.position.set(0, 1.8, 0);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const rim = new DirectionalLight(0x8fb0ff, 1.4);
  rim.position.set(-4, 6, -6);
  scene.add(rim);
  const lanternLight = new PointLight(0xffc27a, 4, 0, 2);
  lanternLight.position.set(EMITTER.x, EMITTER.y + 0.1, EMITTER.z);
  scene.add(lanternLight);
  const bowlLight = new PointLight(0xffa860, 0.5, 0, 2);
  bowlLight.position.set(0, 0.55, 0);
  scene.add(bowlLight);

  const pAz = choreo.pendulum ? pendulumProfileAzimuth(choreo.pendulum.midi) : 3.6;
  const K = KEY_ANGLE;
  const shots: Shot[] = [
    { at: START_TIME - 0.5, az: K - 0.25, el: 0.05, dist: 1.25, follow: 0 },
    { at: -2.0, az: K - 0.05, el: 0.1, dist: 1.1, follow: 0.3 },
    { at: bar(1), az: K + 0.15, el: 0.15, dist: 0.95, follow: 0.85 },
    { at: bar(5), az: K + 0.75, el: 0.24, dist: 0.95, follow: 0.85 },
    { at: bar(9), az: K + 1.3, el: 0.12, dist: 0.9, follow: 0.9 },
    { at: bar(12), az: K + 1.85, el: 0.32, dist: 1.08, follow: 0.7 },
    { at: bar(16), az: K + 2.35, el: 0.18, dist: 1.0, follow: 0.85 },
    { at: bar(20), az: pAz - 0.35, el: 0.08, dist: 0.95, follow: 0.85 },
    { at: bar(24), az: pAz, el: 0.03, dist: 0.92, follow: 0.6 },
    { at: bar(28), az: pAz + 0.3, el: 0.12, dist: 1.0, follow: 0.6 },
    { at: bar(32), az: pAz + 0.75, el: 0.22, dist: 1.0, follow: 0.8 },
    { at: bar(35), az: pAz + 1.15, el: 0.45, dist: 1.12, follow: 0.5 },
    { at: last + 4, az: pAz + 1.45, el: 1.2, dist: 1.22, follow: 0 },
    { at: last + 11, az: pAz + 1.65, el: 1.36, dist: 1.28, follow: 0 },
  ];
  const rig = new CameraRig(shots, notes);

  const machine = buildMachineTable(START_TIME - 1, last + 12, (t) => smoothstep(-3, -1.5, t) * (1 - smoothstep(last + 2, last + 7, t)));
  let bank: SampleBank | null = null;
  let quality = ctx.quality;

  const applyQuality = (q: QualityProfile) => {
    quality = q;
    key.castShadow = q.shadows;
  };
  applyQuality(ctx.quality);

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.85, radius: 0.55, threshold: 0.78 },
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
      // 明るさ: 待機中は薄暗く、ゼンマイを巻くと灯り、終わると落ち着く
      const level = smoothstep(-3.2, -0.8, t) * (1 - 0.45 * smoothstep(last + 5, last + 10, t));
      const lit = 0.28 + 0.72 * level;

      rig.update(t, viewport.aspect, reducedMotion);
      const cam = rig.camera;

      hemi.intensity = 0.6 * lit;
      key.intensity = 80 * lit;
      rim.intensity = 1.4 * lit;
      // ランタン: ビー玉を送り出すたびに明るく脈打つ
      let pulse = 0;
      for (const e of choreo.emissions) {
        const age = t - e;
        if (age >= 0 && age < 1.5) pulse += Math.exp(-age / 0.3);
      }
      tower.lanternMaterial.emissiveIntensity = 0.35 + 1.4 * level + 2.2 * pulse;
      lanternLight.intensity = 1 + 4 * level + 5 * pulse;
      bowlLight.intensity = 0.15 + 0.35 * level;

      // 巻き鍵: 開始直後に 2 回転
      tower.setKeyTurn(-Math.PI * 4 * smoothstep(-3.8, -2.4, t));

      const glowScale = quality.bloom ? 1 : 1.35;
      tower.update(t, glowScale);
      marbles.update(t, cam.position, reducedMotion ? 0.5 : 1);
      pendulum?.update(t);
      lift.update(machine(t));

      const pr = viewport.pixelRatio;
      const reveal = smoothstep(last + 0.5, last + 4.5, t);
      lattice.update(t, 0.06 + 0.16 * reveal, reducedMotion ? 0.6 : 1, 2.0 * pr, viewport.width * pr, viewport.height * pr);
      sparks.update(t, pr, Math.min(viewport.width, viewport.height) / 700 + 0.6);
      sky.update(frame.ambientTime, lit, pr);
      dust.update(frame.ambientTime, lit, pr);
    },

    setQuality(q: QualityProfile) {
      applyQuality(q);
    },

    dispose() {
      tower.dispose();
      lift.dispose();
      marbles.dispose();
      pendulum?.dispose();
      lattice.dispose();
      sparks.dispose();
      sky.dispose();
      floor.dispose();
      dust.dispose();
      envTarget.dispose();
      for (const m of Object.values(mats)) m.dispose();
      key.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;

