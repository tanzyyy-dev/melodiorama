import { Color, DirectionalLight, HemisphereLight, Scene, Vector3 } from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig, type Shot } from './camera';
import { START_TIME, buildChoreography } from './choreography';
import { createCues, renderSampleBank, type SampleBank } from './instrument';
import { COMB_ANGLE, DISC_Y } from './layout';
import { Comb } from './scene/comb';
import { Pyramid, createMaterials } from './scene/pyramid';
import { Room, createCandleEnvironment } from './scene/room';
import { VERSE_SECONDS, buildStilleNachtScore } from './score';

export const meta: WorkMeta = {
  id: '0003',
  title: 'Candle Pyramid',
  piece: 'Stille Nacht (Silent Night)',
  composer: 'Franz Xaver Gruber',
  pieceNote: 'First performed on Christmas Eve, 1818',
  tagline: 'A Christmas pyramid, waiting for candlelight.',
  startAction: 'light the candles',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildStilleNachtScore();
  const notes = score.timeline.notes;
  const last = score.timeline.lastNoteTime;
  const choreo = buildChoreography(score.verse, notes);

  const scene = new Scene();
  scene.background = new Color(0x070404);
  const envTarget = createCandleEnvironment(ctx.renderer);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.6;

  const room = new Room();
  scene.add(room.group);
  const mats = createMaterials();
  const pyramid = new Pyramid(choreo, mats);
  scene.add(pyramid.group);
  const comb = new Comb(choreo, mats);
  scene.add(comb.group);

  // 部屋のかすかな明かりと、窓から入る青い夜の光。主な光はろうそく (Pyramid の点光源)
  const hemi = new HemisphereLight(0x5a4a60, 0x180806, 0.35);
  scene.add(hemi);
  const windowLight = new DirectionalLight(0x6f86c8, 0.22);
  windowLight.position.set(0, 5, -8);
  scene.add(windowLight);
  const key = new DirectionalLight(0xffc99a, 0.25);
  key.position.set(3, 7, 5);
  key.castShadow = false;
  scene.add(key);

  const combPoint = new Vector3(Math.cos(COMB_ANGLE) * 1.15, DISC_Y, Math.sin(COMB_ANGLE) * 1.15);
  const V = VERSE_SECONDS;
  const bar = (n: number) => score.timeOf(n, 0);
  // 櫛を斜め前から見る方位 (正面を 0 とする)
  const combAz = COMB_ANGLE - Math.PI / 2 - 0.15;
  const shots: Shot[] = [
    { at: START_TIME - 0.5, az: 0, el: 0.14, dist: 1.25, lookY: 1.7, focus: 0 },
    { at: -3.5, az: 0.05, el: 0.18, dist: 1.1, lookY: 1.7, focus: 0 },
    { at: 0, az: 0.15, el: 0.2, dist: 1.0, lookY: 1.55, focus: 0 },
    // 1 節目の中ほど: 櫛のそばで、ピンが歯を弾く様子
    { at: bar(4), az: combAz, el: 0.62, dist: 0.42, lookY: DISC_Y + 0.05, focus: 1 },
    { at: bar(9), az: combAz + 0.2, el: 0.72, dist: 0.36, lookY: DISC_Y, focus: 1 },
    { at: bar(12), az: 0.4, el: 0.25, dist: 0.9, lookY: 1.6, focus: 0.2 },
    // 2 節目: 上から円盤を見下ろす (ピンの並びが 1 節の楽譜になっている)
    { at: V + bar(2), az: 0.6, el: 0.95, dist: 0.95, lookY: 0.9, focus: 0.1 },
    { at: V + bar(6), az: 0.9, el: 0.75, dist: 0.85, lookY: 1.0, focus: 0.1 },
    // 人形の段と羽根車
    { at: V + bar(10), az: -0.3, el: 0.08, dist: 0.62, lookY: 2.5, focus: 0 },
    // 3 節目: 全体をゆっくり回り、最後に櫛が上がるのを見る
    { at: 2 * V + bar(1), az: -0.5, el: 0.2, dist: 1.0, lookY: 1.9, focus: 0 },
    { at: 2 * V + bar(7), az: -0.1, el: 0.24, dist: 0.95, lookY: 1.7, focus: 0 },
    { at: 2 * V + bar(11), az: combAz - 0.15, el: 0.6, dist: 0.48, lookY: DISC_Y + 0.05, focus: 0.9 },
    { at: last + 1.5, az: combAz - 0.05, el: 0.62, dist: 0.48, lookY: DISC_Y + 0.05, focus: 0.9 },
    // 終わり: 音の止んだピラミッドが、ろうそくの灯で回り続ける
    { at: last + 6, az: 0.1, el: 0.16, dist: 1.15, lookY: 2.0, focus: 0 },
    { at: last + 12, az: 0.2, el: 0.14, dist: 1.25, lookY: 2.0, focus: 0 },
  ];
  const rig = new CameraRig(shots, combPoint);

  let bank: SampleBank | null = null;

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.55, radius: 0.4, threshold: 0.92 },
    startTime: START_TIME,
    creditsTime: last + 5,
    endTime: last + 10,

    async prepareAudio() {
      bank = await renderSampleBank(choreo.teeth);
    },

    createCues(engine: AudioEngine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, choreo);
    },

    update(frame: FrameState) {
      const { t, viewport, reducedMotion } = frame;
      rig.update(t, viewport.aspect, reducedMotion);
      pyramid.update(t, frame.ambientTime);
      comb.update(t);
      room.update(frame.ambientTime, viewport.pixelRatio);
      // ろうそくが灯るまでは部屋がいちばん暗い
      const lit = smoothstep(-7, -5.5, t);
      hemi.intensity = 0.25 + 0.15 * lit;
      key.intensity = 0.12 + 0.18 * lit;
    },

    setQuality(q: QualityProfile) {
      void q;
    },

    dispose() {
      room.dispose();
      pyramid.dispose();
      comb.dispose();
      envTarget.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
