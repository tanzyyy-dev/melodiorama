import {
  Color, DirectionalLight, HemisphereLight, InstancedMesh, Line, Mesh, PMREMGenerator, Scene, SpotLight,
  type BufferGeometry, type Material,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { createCamera } from './camera';
import { createCues, renderSampleBank } from './instrument';
import { buildPlan, START_TIME, TAIL } from './motion';
import { buildScore } from './score';
import { buildDrive } from './scene/drive';
import { buildKokyu } from './scene/kokyu';
import { buildKoto } from './scene/koto';
import { createMaterials, woodGrain } from './scene/materials';
import { buildRoom } from './scene/room';

export const meta: WorkMeta = {
  id: '0009',
  title: 'Sakura Automata',
  piece: 'Sakura Sakura',
  composer: 'Traditional Japanese melody',
  pieceNote: 'Sōkyokushū, No. 2 (1888)',
  tagline: 'A bow and thirteen strings beneath the blossoms.',
  startAction: 'wind the spring',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const plan = buildPlan(score.notes, score.end);
  const camera = createCamera(score);
  const scene = new Scene();
  scene.background = new Color(0x1d2534);
  const studio = new RoomEnvironment();
  const pmrem = new PMREMGenerator(ctx.renderer);
  const env = pmrem.fromScene(studio, 0.05);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.55;
  studio.dispose();
  pmrem.dispose();

  const materials = createMaterials();
  const grain = woodGrain();
  materials.paulownia.map = grain;
  materials.cedar.map = grain;
  const room = buildRoom(materials);
  const drive = buildDrive(materials, plan);
  const kokyu = buildKokyu(materials, plan);
  const koto = buildKoto(materials, plan.koto);
  scene.add(room.group, drive.group, kokyu.group, koto.group);

  const ambient = new HemisphereLight(0xf4decf, 0x555666, 0.98);
  const key = new SpotLight(0xffe0b5, 165, 0, 0.65, 0.64, 2);
  key.position.set(-3.4, 4.9, 3.2);
  key.target.position.set(-0.25, 0.75, 0.1);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.019;
  key.shadow.bias = -0.00021;
  const moon = new DirectionalLight(0xc2d7f9, 2.12);
  moon.position.set(-1.5, 4.3, -4.0);
  const bounce = new DirectionalLight(0xd6af97, 0.54);
  bounce.position.set(2.0, 2.7, 1.82);
  scene.add(ambient, key, key.target, moon, bounce);
  const setQuality = (quality: QualityProfile) => { key.castShadow = quality.shadows; };
  setQuality(ctx.quality);
  let banks: ReturnType<typeof renderSampleBank> | undefined;

  return {
    meta, scene, camera: camera.cam,
    bloom: { strength: 0.10, radius: 0.35, threshold: 1.12 },
    startTime: START_TIME,
    creditsTime: score.end + 2.9,
    endTime: score.end + TAIL,
    async prepareAudio() { banks = renderSampleBank(score.notes); },
    createCues(engine) {
      if (!banks) throw new Error('prepareAudio() must complete first');
      return createCues(engine, banks, score.notes);
    },
    update({ t, viewport, reducedMotion }) {
      camera.update(t, viewport.aspect, reducedMotion);
      drive.update(t);
      kokyu.update(t);
      koto.update(t);
      const swell = smoothstep(START_TIME + 0.3, -0.61, t) *
        (1 - 0.77 * smoothstep(score.end + 1.1, score.end + TAIL, t));
      key.intensity = 165 * (0.70 + 0.30 * swell);
      room.light.intensity = 2.4 * (0.85 + 0.15 * swell);
      room.shade.emissiveIntensity = 0.28 + 0.10 * swell;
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
      room.floorMap.dispose();
      grain.dispose();
      env.dispose();
      key.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
