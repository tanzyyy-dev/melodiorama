import { Color, DirectionalLight, HemisphereLight, Scene, Vector3 } from 'three';
import type { AudioEngine } from '../../core/audio/engine';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import { lastIndexAtOrBefore } from '../../core/timeline/types';
import type { FrameState, WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig, type Shot } from './camera';
import { START_TIME, buildChoreography, dropHeight } from './choreography';
import { createCues, envelope, renderSampleBank, type SampleBank } from './instrument';
import { MOON_POS } from './layout';
import { buildGymnopedieScore } from './score';
import { Bells } from './scene/bells';
import { GlowLayer } from './scene/glow';
import { Lanterns } from './scene/lanterns';
import { Motes } from './scene/motes';
import { Sky } from './scene/sky';
import { Trail } from './scene/trail';
import { MAX_RIPPLES, Water } from './scene/water';
import type { Ripple } from './choreography';

export const meta: WorkMeta = {
  id: '0002',
  title: 'Lantern Lake',
  piece: 'Gymnopédie No. 1',
  composer: 'Erik Satie',
  pieceNote: 'Trois Gymnopédies (1888)',
  tagline: 'A still lake under the moon, waiting for a song.',
  startAction: 'wake the lake',
};

function create(_ctx: WorkSetupContext): WorkInstance {
  const score = buildGymnopedieScore();
  const notes = score.timeline.notes;
  const last = score.timeline.lastNoteTime;
  const choreo = buildChoreography(notes);
  const bar = (n: number) => score.timeOf(n, 0);

  const scene = new Scene();
  scene.background = new Color(0x020309);

  const sky = new Sky();
  scene.add(sky.group);
  const water = new Water();
  scene.add(water.mesh);
  const lanterns = new Lanterns(choreo);
  scene.add(lanterns.group);
  const bells = new Bells(choreo);
  scene.add(bells.group);
  const glow = new GlowLayer(160);
  scene.add(glow.mesh, glow.mirror);
  const trail = new Trail(choreo);
  scene.add(trail.mesh, trail.mirror);
  const motes = new Motes(choreo);
  scene.add(motes.mesh, motes.mirror);

  // 月明かり (灯籠と鈴の形を見せる程度の弱い光)
  const hemi = new HemisphereLight(0x3a4a80, 0x05060a, 0.7);
  scene.add(hemi);
  const moonLight = new DirectionalLight(0xc4d0ff, 0.9);
  moonLight.position.copy(MOON_POS);
  scene.add(moonLight);

  const shots: Shot[] = [
    { at: START_TIME - 0.5, az: 0, el: 0.05, dist: 1.35, lookY: 2.6 },
    { at: -1, az: 0.05, el: 0.08, dist: 1.2, lookY: 2.0 },
    { at: bar(1), az: 0.15, el: 0.12, dist: 1.0, lookY: 1.2 },
    // 光の精が月から降りてきて、旋律が始まる
    { at: bar(5), az: 0.3, el: 0.17, dist: 0.95, lookY: 1.7 },
    { at: bar(9), az: 0.45, el: 0.1, dist: 0.9, lookY: 1.3 },
    { at: bar(13), az: 0.2, el: 0.2, dist: 1.0, lookY: 1.8 },
    { at: bar(17), az: -0.1, el: 0.28, dist: 1.0, lookY: 1.6 },
    // 中間部: 水面すれすれから、波紋と映り込み
    { at: bar(22), az: -0.4, el: 0.07, dist: 0.92, lookY: 1.5 },
    { at: bar(27), az: -0.25, el: 0.16, dist: 0.95, lookY: 2.0 },
    { at: bar(32), az: 0.0, el: 0.22, dist: 1.05, lookY: 1.8 },
    // 第 1 括弧の終わり: 空に増えた星を見上げる
    { at: bar(38), az: 0.15, el: 0.08, dist: 1.25, lookY: 3.0 },
    { at: bar(40), az: 0.4, el: 0.18, dist: 1.0, lookY: 1.7 },
    { at: bar(48), az: 0.55, el: 0.1, dist: 0.92, lookY: 1.4 },
    // 2 回目の中ほど: 上から灯籠の輪を見下ろし、和音の形を見せる
    { at: bar(56), az: 0.1, el: 0.5, dist: 1.0, lookY: 1.0 },
    { at: bar(61), az: -0.35, el: 0.1, dist: 0.95, lookY: 1.6 },
    { at: bar(66), az: -0.15, el: 0.2, dist: 1.0, lookY: 1.9 },
    { at: bar(71), az: 0.05, el: 0.18, dist: 1.1, lookY: 2.0 },
    // 終わり: 光の精が月へ帰り、和音の数だけの星が残る夜空
    { at: last, az: 0.0, el: 0.08, dist: 1.3, lookY: 3.2 },
    { at: last + 8, az: 0.0, el: 0.04, dist: 1.5, lookY: 5.0 },
    { at: last + 14, az: 0.0, el: 0.04, dist: 1.55, lookY: 5.2 },
  ];
  const rig = new CameraRig(shots);

  const dropTimes = choreo.drops.map((d) => d.time);
  const melodyTimes = choreo.melody.map((n) => n.time);
  const ripples: Ripple[] = [];
  const p = new Vector3();
  let bank: SampleBank | null = null;

  return {
    meta,
    scene,
    camera: rig.camera,
    bloom: { strength: 0.9, radius: 0.5, threshold: 0.62 },
    startTime: START_TIME,
    creditsTime: last + 8,
    endTime: last + 14,

    async prepareAudio() {
      bank = await renderSampleBank(notes);
    },

    createCues(engine: AudioEngine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, notes, choreo.lanterns);
    },

    update(frame: FrameState) {
      const { t, viewport, reducedMotion } = frame;
      // 前奏で月の光の柱が降り、終わると消えていく
      const wake = smoothstep(START_TIME + 0.3, -1.2, t);
      const beam = wake * (1 - smoothstep(last + 7, last + 12, t));
      rig.update(t, viewport.aspect, reducedMotion);
      const cam = rig.camera;

      glow.begin();
      lanterns.update(t, wake, glow);
      bells.update(t, wake, glow);

      // 光の雫: 柱の中を降りて、湖面に触れた瞬間に小さくはじける
      for (let i = lastIndexAtOrBefore(dropTimes, t + 2.5); i >= 0; i--) {
        const d = choreo.drops[i];
        if (t - d.time > 1.5) break;
        const y = dropHeight(d, t);
        if (y !== null) {
          const appear = smoothstep(d.time - 2.0, d.time - 1.6, t);
          const k = (1.2 + 1.5 * d.velocity) * appear;
          glow.add(p.set(0, y + d.size * 0.5, 0), 0.75 * k, 0.85 * k, 1.25 * k, d.size * 3.2);
        } else if (t >= d.time) {
          const age = t - d.time;
          const k = Math.exp(-age / 0.28) * (1.5 + 2 * d.velocity);
          glow.add(p.set(0, 0.03, 0), 0.7 * k, 0.82 * k, 1.2 * k, 0.4 + age * 1.6);
        }
      }

      // 光の精: 触れた鈴の響きに合わせて明るさが揺れる
      const presence = choreo.spiritPresence(t);
      if (presence > 0) {
        const mi = lastIndexAtOrBefore(melodyTimes, t);
        const ring = mi >= 0 ? envelope(choreo.melody[mi], t) : 0;
        const k = presence * (2.2 + 1.6 * ring);
        choreo.spirit(t, p);
        glow.add(p, 1.0 * k, 0.9 * k, 0.7 * k, 0.34 + 0.16 * ring);
      }
      glow.end();

      trail.update(t, cam);
      motes.update(t, frame.ambientTime, 1);
      choreo.activeRipples(t, ripples);
      if (ripples.length > MAX_RIPPLES) ripples.length = MAX_RIPPLES;
      water.update(t, ripples, 0.85 + 0.15 * wake, Math.min(1.5, lanterns.totalLevel * 0.5));
      sky.update(cam, frame.ambientTime, wake, beam, viewport.pixelRatio);
      hemi.intensity = 0.5 + 0.3 * wake;
    },

    setQuality(q: QualityProfile) {
      void q;
    },

    dispose() {
      sky.dispose();
      water.dispose();
      lanterns.dispose();
      bells.dispose();
      glow.dispose();
      trail.dispose();
      motes.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
