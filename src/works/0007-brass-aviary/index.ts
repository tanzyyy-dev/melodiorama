import {
  Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Mesh, PMREMGenerator, Scene, SpotLight,
  type BufferGeometry, type Material,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { CameraRig } from './camera';
import { createCues, renderSampleBank } from './instrument';
import { START_TIME, buildPipes, createDrive } from './organ';
import { buildCase } from './scene/case';
import { buildGallery } from './scene/gallery';
import { createMaterials } from './scene/model';
import { buildPump } from './scene/pump';
import { buildScore } from './score';

export const meta: WorkMeta = {
  id: '0007',
  title: 'Brass Aviary',
  piece: 'Rondo alla turca, K. 331',
  composer: 'Wolfgang Amadeus Mozart',
  pieceNote: 'Piano Sonata No. 11, final movement',
  tagline: 'Two bellows give an organ its breath.',
  startAction: 'wake the bellows',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const pipes = buildPipes(score.notes);
  const scene = new Scene();
  scene.background = new Color(0x322b28);
  scene.fog = new Fog(0x302b28, 9, 23);
  const studio = new RoomEnvironment();
  const pmrem = new PMREMGenerator(ctx.renderer);
  const environment = pmrem.fromScene(studio, 0.04);
  studio.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.74;

  const materials = createMaterials();
  const cabinet = buildCase(pipes, materials);
  const pump = buildPump(materials, createDrive(score.end));
  scene.add(buildGallery(), cabinet.group, pump.group);
  const sky = new HemisphereLight(0xffebcf, 0x554039, 0.98);
  const key = new SpotLight(0xffe2b4, 260, 0, 0.50, 0.48, 2);
  key.position.set(-3.6, 5.8, 3.3);
  key.target.position.set(0, 1.35, -0.05);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.00016;
  key.shadow.normalBias = 0.018;
  const rim = new DirectionalLight(0xa6dbfa, 2.1);
  rim.position.set(2.8, 3.8, -2.4);
  scene.add(sky, key, key.target, rim);

  const rig = new CameraRig(pipes, score.sectionTimes, score.end);
  const applyQuality = (quality: QualityProfile) => { key.castShadow = quality.shadows; };
  applyQuality(ctx.quality);
  let bank: ReturnType<typeof renderSampleBank> | undefined;

  return {
    meta, scene, camera: rig.camera,
    bloom: { strength: 0.16, radius: 0.37, threshold: 0.97 },
    startTime: START_TIME,
    creditsTime: score.end + 3.4,
    endTime: score.end + 6.2,

    async prepareAudio() {
      bank = renderSampleBank(pipes);
    },

    createCues(engine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, score.notes);
    },

    update({ t, viewport, reducedMotion }) {
      rig.update(t, viewport.aspect, reducedMotion);
      cabinet.update(t);
      pump.update(t);
      const lit = 0.74 + 0.26 * smoothstep(START_TIME + 0.2, -1.6, t) *
        (1 - smoothstep(score.end + 1.2, score.end + 6.2, t));
      scene.environmentIntensity = 0.74 * lit;
      key.intensity = 260 * lit;
    },

    setQuality: applyQuality,

    dispose() {
      const geometries = new Set<BufferGeometry>();
      const surfaces = new Set<Material>();
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        if (object instanceof InstancedMesh) object.dispose();
        geometries.add(object.geometry);
        for (const material of [object.material].flat()) surfaces.add(material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of surfaces) material.dispose();
      environment.dispose();
      key.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
