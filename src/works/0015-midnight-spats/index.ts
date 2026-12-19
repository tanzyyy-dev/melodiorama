import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three';
import { smoothstep } from '../../core/math';
import { fitDistance, splineAt } from '../../core/render/framing';
import type { WorkModule } from '../../core/work';
import { choreography } from './dance';
import { createCues, renderSampleBank } from './instrument';
import { buildScore } from './score';
import { brogue } from './shoe';
import { floorArt, setPiece } from './theatre';

export const meta = {
  id: '0015',
  title: 'Midnight Spats',
  piece: 'The Entertainer',
  composer: 'Scott Joplin',
  pieceNote: 'A Ragtime Two Step (1902)',
  tagline: 'Eight shoes take the stage after midnight.',
  startAction: 'raise the lights',
};

const work: WorkModule = {
  meta,
  create(ctx) {
    const music = buildScore();
    const scene = new Scene();
    scene.background = new Color(0x090519);
    const camera = new PerspectiveCamera(34, 1, 0.2, 75);
    const art = floorArt();
    const sets = [setPiece(false, art), setPiece(true, art)];
    for (const { group } of sets) scene.add(group);
    const key = new DirectionalLight(0xffefd7, 2);
    key.position.set(-3, 6, 4);
    const rim = new DirectionalLight(0x87ccff, 2.6);
    rim.position.set(2, 4, -5);
    scene.add(key, rim, new HemisphereLight(0xffdabb, 0xd58a7f, 0.88));
    const cast = choreography(music.notes).map((dance, i) => {
      const group = new Group();
      const shoe = brogue(i < 4);
      const shadow = new Mesh(
        new PlaneGeometry(1.6, 2.8),
        new MeshBasicMaterial({ map: art.shade, transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.016;
      shadow.renderOrder = 1;
      const light = new Mesh(
        new PlaneGeometry(2.4, 2.97),
        new MeshBasicMaterial({
          map: art.flare,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      );
      light.position.y = 0.022;
      light.rotation.x = -Math.PI / 2;
      light.renderOrder = 2;
      group.add(shoe, shadow, light);
      scene.add(group);
      return { shoe, shadow, light, group, dance };
    });
    const times = [-4, ...[0, 4, 20, 36, 52, 68, 84, 100, 116, 120, 136, 148, 152].map((i) => music.time(8 * i))];
    let bank: Awaited<ReturnType<typeof renderSampleBank>> | undefined;
    let quality = ctx.quality;
    return {
      meta,
      scene,
      camera,
      startTime: -4,
      creditsTime: music.end + 1,
      endTime: music.end + 4,
      bloom: { strength: 0.45, radius: 0.3, threshold: 0.94 },
      async prepareAudio() {
        bank = await renderSampleBank(music.notes);
      },
      createCues(engine) {
        if (!bank) throw new Error('Theatre not ready');
        return createCues(engine, bank, music.notes);
      },
      update({ t, reducedMotion, viewport: { aspect } }) {
        const narrow = aspect < 0.82;
        sets[0].group.visible = !narrow;
        sets[1].group.visible = narrow;
        const floor = sets[Number(narrow)].floor;
        cast.forEach(({ shoe, shadow, light, group, dance }, i) => {
          const { x, y, z } = floor.marks[i];
          group.position.set(x, y, z);
          const pose = dance(t);
          shoe.position.y = 0.023 + pose.height;
          shoe.rotation.set(pose.tilt, pose.yaw, pose.roll, 'YXZ');
          shadow.rotation.z = pose.yaw;
          shadow.material.opacity = 0.95 - 0.85 * pose.height;
          light.material.opacity = (quality.bloom ? 2.5 : 1.88) * pose.resonance;
          light.scale.setScalar(0.73 + 0.27 * pose.pitch);
          shoe.material.emissive.setRGB(0.35, 0.11, 0.018).multiplyScalar(pose.resonance);
        });
        const angle = (keys: number[]) => (reducedMotion ? 0 : splineAt(times, keys, t));
        const yaw =
          angle([0, 0, 0.09, -0.14, 0, 0.15, -0.04, 0.13, -0.12, 0, 0.05, -0.13, 0.06, 0]) * (narrow ? 0.6 : 1);
        const tilt = 0.43 + angle([0, 0, -0.05, 0.1, 0.06, -0.04, 0, -0.06, 0.08, 0, 0.04, -0.03, 0.05, 0]);
        const d = fitDistance({
          width: floor.width + (narrow ? 1.1 : 1),
          height: narrow ? 12.9 : 7.8,
          depth: narrow ? 4.4 : 2.2,
          aspect,
          fovDeg: camera.fov,
        });
        camera.aspect = aspect;
        camera.position.set(
          d * Math.cos(tilt) * Math.sin(yaw),
          (narrow ? -0.5 : 0.02) + d * Math.sin(tilt),
          d * Math.cos(tilt) * Math.cos(yaw),
        );
        camera.lookAt(0, narrow ? -0.5 : 0.02, 0);
        camera.updateProjectionMatrix();
        key.intensity = 1.1 + 1.84 * smoothstep(-4, -0.32, t) * (1 - smoothstep(music.end, music.end + 2, t));
      },
      setQuality(next) {
        quality = next;
      },
      dispose() {
        scene.traverse((obj) => {
          if (obj instanceof Mesh) {
            obj.geometry.dispose();
            obj.material.dispose();
          }
        });
        Object.values(art).forEach((tex) => tex.dispose());
      },
    };
  },
};

export default work;
