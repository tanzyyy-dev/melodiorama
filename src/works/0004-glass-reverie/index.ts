import { Color, HemisphereLight, Scene } from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig, type Shot } from './camera';
import { START_TIME, buildChoreography } from './choreography';
import { createCues, renderSampleBank, type SampleBank } from './instrument';
import { FINIAL_Y, buildLayout } from './layout';
import { Fairies } from './scene/fairies';
import { FairyLights } from './scene/fairyLight';
import { Glasses } from './scene/glasses';
import { Stand } from './scene/stand';
import { buildTraumereiScore } from './score';

export const meta: WorkMeta = {
  id: '0004',
  title: 'Glass Reverie',
  piece: 'Träumerei',
  composer: 'Robert Schumann',
  pieceNote: 'Kinderszenen, Op. 15 No. 7 (1838)',
  tagline: 'Glasses of water, and fairies asleep in a crystal.',
  startAction: 'wake the fairies',
};

function create(_ctx: WorkSetupContext): WorkInstance {
  const score = buildTraumereiScore();
  const notes = score.timeline.notes;
  const layout = buildLayout(notes.map((n) => n.midi));
  const choreo = buildChoreography(notes, layout);
  const last = score.timeline.lastNoteTime;
  // 最後の和音の余韻 (instrument.ts の TAIL_TAUS) が止まり、妖精が眠りにつくまで
  const endTime = choreo.lastEnd + 14;

  const scene = new Scene();
  scene.background = new Color(0x04050b);
  const lights = new FairyLights(choreo);
  const stand = new Stand(layout, lights);
  scene.add(stand.group);
  const glasses = new Glasses(layout.glasses, choreo, lights);
  scene.add(glasses.water, glasses.surfaces, glasses.shells, glasses.finial);
  const fairies = new Fairies(choreo);
  scene.add(fairies.mesh);

  // 夜の部屋のごく弱い明かり (台とグラスの形がかろうじて見える程度)。主な光は妖精
  const hemi = new HemisphereLight(0x34405e, 0x0a0705, 0.3);
  scene.add(hemi);

  const bar = (n: number, u = 0) => score.timeOfBar(n, u);
  // 正面手前の段の中ほど (旋律の多いグラスのあたり)
  const shots: Shot[] = [
    { at: START_TIME, az: 0.15, el: 0.32, dist: 0.42, fx: 0, lookY: FINIAL_Y - 0.1, fz: 0 },
    { at: -2.2, az: 0.1, el: 0.4, dist: 0.62, fx: 0, lookY: 1.2, fz: 0.1 },
    { at: 0, az: 0.05, el: 0.48, dist: 0.85, fx: 0, lookY: 0.75, fz: 0.25 },
    { at: bar(3), az: -0.1, el: 0.5, dist: 0.88, fx: 0, lookY: 0.6, fz: 0.3 },
    // 旋律の段に寄る
    { at: bar(5), az: 0.25, el: 0.42, dist: 0.5, fx: 0.25, lookY: 0.95, fz: 0.75 },
    { at: bar(8), az: 0.4, el: 0.4, dist: 0.5, fx: 0.35, lookY: 0.95, fz: 0.65 },
    // 反復: 右手から
    { at: bar(9), az: 0.75, el: 0.36, dist: 0.8, fx: 0, lookY: 0.6, fz: 0 },
    { at: bar(12), az: 0.95, el: 0.45, dist: 0.78, fx: 0, lookY: 0.6, fz: 0 },
    // 真上から: 音階が輪から輪へ、らせん階段のように上っていく
    { at: bar(14), az: 0.5, el: 1.25, dist: 0.95, fx: 0, lookY: 0.4, fz: 0 },
    { at: bar(16), az: 0.1, el: 1.2, dist: 0.95, fx: 0, lookY: 0.4, fz: 0 },
    // 中間部: 水面すれすれから、さざ波と妖精の映り込み
    { at: bar(17), az: -0.35, el: 0.16, dist: 0.5, fx: -0.2, lookY: 0.95, fz: 0.5 },
    { at: bar(20), az: -0.6, el: 0.2, dist: 0.48, fx: -0.3, lookY: 0.9, fz: 0.4 },
    { at: bar(22), az: -0.8, el: 0.3, dist: 0.62, fx: -0.3, lookY: 0.7, fz: 0.2 },
    // 低音の鉢
    { at: bar(23), az: -0.5, el: 0.5, dist: 0.55, fx: -0.6, lookY: 0.35, fz: 1.4 },
    { at: bar(24, 8), az: -0.25, el: 0.45, dist: 0.8, fx: 0, lookY: 0.55, fz: 0.4 },
    // 再現部: 正面から全体
    { at: bar(25), az: 0, el: 0.5, dist: 0.9, fx: 0, lookY: 0.6, fz: 0.25 },
    { at: bar(28), az: 0.3, el: 0.42, dist: 0.7, fx: 0.2, lookY: 0.85, fz: 0.45 },
    // フェルマータの A5
    { at: bar(30), az: 0.45, el: 0.34, dist: 0.45, fx: 0.35, lookY: 1.15, fz: 0.4 },
    { at: bar(31), az: 0.3, el: 0.4, dist: 0.7, fx: 0.1, lookY: 0.9, fz: 0.25 },
    // 終わり: 妖精が水晶玉へ帰って眠る
    { at: last + 3, az: 0.1, el: 0.42, dist: 0.85, fx: 0, lookY: 0.9, fz: 0.15 },
    { at: endTime - 2, az: 0.05, el: 0.32, dist: 0.5, fx: 0, lookY: FINIAL_Y - 0.15, fz: 0 },
    { at: endTime, az: 0.05, el: 0.32, dist: 0.48, fx: 0, lookY: FINIAL_Y - 0.15, fz: 0 },
  ];
  const rig = new CameraRig(shots);

  let bank: SampleBank | null = null;

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.7, radius: 0.45, threshold: 0.8 },
    startTime: START_TIME,
    creditsTime: choreo.allHome,
    endTime,

    async prepareAudio() {
      bank = await renderSampleBank(layout.glasses);
    },

    createCues(engine: AudioEngine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, choreo);
    },

    update(frame: FrameState) {
      const { t, viewport, reducedMotion } = frame;
      rig.update(t, viewport.aspect, reducedMotion);
      lights.update(t);
      const awake = smoothstep(-4.6, -2.4, t);
      glasses.update(t, 0.6 + 0.4 * awake);
      fairies.update(t, frame.ambientTime);
      hemi.intensity = 0.22 + 0.1 * awake;
    },

    setQuality(q: QualityProfile) {
      void q;
    },

    dispose() {
      stand.dispose();
      glasses.dispose();
      fairies.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
