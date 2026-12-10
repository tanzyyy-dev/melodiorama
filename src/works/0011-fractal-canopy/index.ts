import {
  Color, Fog, HemisphereLight, InstancedMesh, Line, Mesh, PMREMGenerator, Scene, type BufferGeometry, type Material,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { createCamera } from './camera';
import { createCues, renderSampleBank } from './instrument';
import { buildMotion, START_TIME, TAIL } from './motion';
import { buildScore } from './score';
import { buildCourt } from './scene/court';
import { createMaterials, flagstones, grainTexture } from './scene/materials';
import { buildPlinth } from './scene/plinth';
import { buildTree } from './scene/tree';

export const meta: WorkMeta = {
  id: '0011',
  title: 'Fractal Canopy',
  piece: 'Canon in D',
  composer: 'Johann Pachelbel',
  pieceNote: 'Canon for three violins and basso continuo (c. 1694)',
  tagline: 'Every branch is the whole tree, an octave higher.',
  startAction: 'release the weight',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const motion = buildMotion(score);
  const camera = createCamera(score);
  const scene = new Scene();
  scene.background = new Color(0x0d1320);
  scene.fog = new Fog(0x0d1320, 9, 22);
  const studio = new RoomEnvironment();
  const pmrem = new PMREMGenerator(ctx.renderer);
  const env = pmrem.fromScene(studio, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.42;
  studio.dispose();
  pmrem.dispose();

  const materials = createMaterials();
  const wood = grainTexture(1694, '#e6dccd', ['#9c856c', '#cbb9a2'], 64);
  const stone = flagstones(1653);
  materials.walnut.map = wood;
  const court = buildCourt(stone);
  const plinth = buildPlinth(materials, motion);
  const tree = buildTree(materials, motion);
  scene.add(court.group, plinth.group, tree.group);
  const ambient = new HemisphereLight(0xb9c6e6, 0x2a2622, 0.55);
  scene.add(ambient);

  const setQuality = (quality: QualityProfile) => { court.key.castShadow = quality.shadows; };
  setQuality(ctx.quality);
  let bank: ReturnType<typeof renderSampleBank> | undefined;

  return {
    meta, scene, camera: camera.cam,
    bloom: { strength: 0.08, radius: 0.3, threshold: 1.3 },
    startTime: START_TIME,
    creditsTime: score.final + 3.4,
    endTime: score.final + TAIL,
    async prepareAudio() { bank = renderSampleBank(score.notes); },
    createCues(engine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, motion.strikes);
    },
    update({ t, viewport, reducedMotion }) {
      camera.update(t, viewport.aspect, reducedMotion);
      plinth.update(t);
      tree.update(t);
      // 月明かりは最初から差している。室内の明かりだけが、始まりにゆっくり上がり、終わりにゆっくり下がる
      const swell = smoothstep(START_TIME, -2.5, t) * (1 - 0.5 * smoothstep(score.final + 2, score.final + TAIL, t));
      court.warm.intensity = 40 * (0.55 + 0.45 * swell);
    },
    setQuality,
    dispose() {
      const geometries = new Set<BufferGeometry>();
      const surfaces = new Set<Material>();
      scene.traverse((object) => {
        if (!(object instanceof Mesh || object instanceof Line)) return;
        if (object instanceof InstancedMesh) object.dispose();
        geometries.add(object.geometry);
        for (const material of [object.material].flat()) surfaces.add(material);
      });
      for (const g of geometries) g.dispose();
      for (const m of surfaces) m.dispose();
      court.dispose();
      wood.dispose();
      stone.dispose();
      env.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
