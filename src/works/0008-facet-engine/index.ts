import {
  DirectionalLight, HemisphereLight, InstancedMesh, LineSegments, Mesh, PMREMGenerator, Scene, SpotLight,
  type BufferGeometry, type Material,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { createCamera } from './camera';
import { createCues, renderSampleBank } from './instrument';
import { buildLayout } from './layout';
import { createMotion, RING_OUT, START_TIME } from './motion';
import { buildScore } from './score';
import { buildChamber } from './scene/chamber';
import { buildEngine } from './scene/engine';
import { buildFacets } from './scene/facets';

export const meta: WorkMeta = {
  id: '0008',
  title: 'Facet Engine',
  piece: 'In the Hall of the Mountain King, Op. 46 No. 4',
  composer: 'Edvard Grieg',
  pieceNote: 'Peer Gynt Suite No. 1 · composer’s piano version',
  tagline: 'A crystal that opens one note at a time.',
  startAction: 'unlock the crystal',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const layout = buildLayout(score.notes);
  const motion = createMotion(score, layout);
  const rig = createCamera(score);
  const scene = new Scene();
  const environmentScene = new RoomEnvironment();
  const pmrem = new PMREMGenerator(ctx.renderer);
  const reflection = pmrem.fromScene(environmentScene, 0.06);
  environmentScene.dispose();
  pmrem.dispose();
  scene.environment = reflection.texture;
  scene.environmentIntensity = 0.77;

  const shell = buildFacets(layout.facets, motion);
  const engine = buildEngine();
  scene.add(buildChamber(), engine.group, shell.group);
  const ambient = new HemisphereLight(0xc8bcfa, 0x4a2c44, 1.17);
  const light = new SpotLight(0xffe0bc, 244, 0, 0.51, 0.57, 2);
  light.position.set(-5.2, 6.4, 6.6);
  light.target.position.set(0, -0.30, 0);
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.normalBias = 0.018;
  light.shadow.bias = -0.00048;
  const rim = new DirectionalLight(0xaea9ff, 1.78);
  rim.position.set(4.1, 4.1, -3.8);
  const side = new DirectionalLight(0xff9587, 0.63);
  side.position.set(3.6, 0.3, 2.1);
  scene.add(ambient, light, light.target, rim, side);
  const setQuality = (quality: QualityProfile) => { light.castShadow = quality.shadows; };
  setQuality(ctx.quality);
  let bank: ReturnType<typeof renderSampleBank> | undefined;

  return {
    meta, scene, camera: rig.camera,
    bloom: { strength: 0.14, radius: 0.38, threshold: 1.10 },
    startTime: START_TIME,
    creditsTime: score.end + 2.85,
    endTime: score.end + RING_OUT,
    async prepareAudio() {
      bank = renderSampleBank(score.notes);
    },
    createCues(audio) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(audio, bank, score.notes, layout.panForPitch);
    },
    update({ t, viewport, reducedMotion }) {
      const frame = motion.describe(t);
      rig.update(t, viewport.aspect, reducedMotion);
      shell.update(t, frame);
      engine.update(frame);
      const lit = 0.69 + 0.31 * smoothstep(START_TIME + 0.3, -0.42, t) *
        (1 - 0.79 * smoothstep(score.end + 1.4, score.end + RING_OUT, t));
      light.intensity = 244 * lit;
      scene.environmentIntensity = 0.77 * lit;
    },
    setQuality,
    dispose() {
      const geometries = new Set<BufferGeometry>();
      const materials = new Set<Material>();
      scene.traverse((obj) => {
        if (!(obj instanceof Mesh || obj instanceof LineSegments)) return;
        if (obj instanceof InstancedMesh) obj.dispose();
        geometries.add(obj.geometry);
        for (const material of [obj.material].flat()) materials.add(material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      reflection.dispose();
      light.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
