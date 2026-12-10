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
import { Globe } from './scene/globe';
import { Pyramid, createMaterials } from './scene/pyramid';
import { buildSnow } from './snow';
import { TIER1_ENGAGE, TIER2_ENGAGE } from './drive';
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
  const endTime = last + 18;
  const snow = buildSnow(endTime + 1);
  const globe = new Globe(snow, mats);
  scene.add(globe.group);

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
    { at: START_TIME - 0.5, az: -0.2, el: 0.12, dist: 1.05, lookY: 2.3, focus: 0 },
    { at: -3.5, az: -0.15, el: 0.16, dist: 0.95, lookY: 2.2, focus: 0 },
    // 演奏の始まり: ポンプが回り出し、底に積もった雪が揚げ管から吹き上がる
    { at: 0, az: -0.1, el: 0.18, dist: 0.95, lookY: 2.3, focus: 0 },
    // 1 節目の中ほど: 櫛のそばで、ピンが歯を弾く様子
    { at: bar(4), az: combAz, el: 0.62, dist: 0.36, lookY: DISC_Y + 0.05, focus: 1 },
    { at: bar(9), az: combAz + 0.2, el: 0.72, dist: 0.31, lookY: DISC_Y, focus: 1 },
    { at: bar(12), az: -0.3, el: 0.22, dist: 0.8, lookY: 1.9, focus: 0.1 },
    // 2 節目の頭: 止め車が送られ、下段のクラッチがつながって中央の柱と人形が回り出す
    { at: TIER1_ENGAGE - 1.2, az: -0.05, el: 0.1, dist: 0.5, lookY: 1.75, focus: 0 },
    { at: V + bar(3), az: -0.35, el: 0.16, dist: 0.5, lookY: 1.8, focus: 0 },
    // 上から円盤と段を見下ろす (ピンの並びが 1 節の楽譜。下段は円盤の 3 倍の速さ)
    { at: V + bar(6), az: 0.7, el: 0.95, dist: 0.8, lookY: 1.1, focus: 0.1 },
    { at: V + bar(9), az: 0.9, el: 0.6, dist: 0.8, lookY: 1.4, focus: 0.1 },
    { at: V + bar(12), az: -0.25, el: 0.12, dist: 0.75, lookY: 2.4, focus: 0 },
    // 3 節目の頭: 上段のクラッチもつながり、上段が逆向きに回り出す (上の歯車箱)
    { at: TIER2_ENGAGE - 1.2, az: -0.2, el: 0.04, dist: 0.48, lookY: 2.75, focus: 0 },
    { at: 2 * V + bar(3), az: -0.45, el: 0.08, dist: 0.5, lookY: 2.65, focus: 0 },
    // 全体: 2 つの段が逆向きに回り、雪が降る
    { at: 2 * V + bar(6), az: -0.6, el: 0.2, dist: 0.92, lookY: 2.3, focus: 0 },
    { at: 2 * V + bar(9), az: -0.2, el: 0.24, dist: 0.88, lookY: 2.2, focus: 0 },
    { at: 2 * V + bar(11), az: combAz - 0.15, el: 0.6, dist: 0.42, lookY: DISC_Y + 0.05, focus: 0.9 },
    { at: last + 1.5, az: combAz - 0.05, el: 0.62, dist: 0.42, lookY: DISC_Y + 0.05, focus: 0.9 },
    // 終わり: 段は止まり、雪は底に沈んでいく。ろうそくは灯ったまま、羽根車と円盤は回り続ける
    { at: last + 6, az: -0.15, el: 0.14, dist: 0.95, lookY: 2.3, focus: 0 },
    { at: last + 12, az: -0.2, el: 0.12, dist: 1.0, lookY: 2.3, focus: 0 },
    { at: endTime, az: -0.25, el: 0.12, dist: 1.05, lookY: 2.3, focus: 0 },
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
    endTime,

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
      let light = 0;
      for (let i = 0; i < 8; i++) light += choreo.candleLevel(i, t) / 8;
      globe.update(t, rig.camera, viewport.height * viewport.pixelRatio, 0.25 + 0.75 * light);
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
      globe.dispose();
      envTarget.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
