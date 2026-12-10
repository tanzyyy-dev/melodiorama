import {
  Color, DirectionalLight, HemisphereLight, InstancedMesh, Line, Mesh, PMREMGenerator, Scene,
  type BufferGeometry, type Material,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { smoothstep } from '../../core/math';
import type { QualityProfile } from '../../core/render/quality';
import type { WorkInstance, WorkMeta, WorkModule, WorkSetupContext } from '../../core/work';
import { createCamera } from './camera';
import { createCues, renderSampleBank } from './instrument';
import { buildMotion, START_TIME, TAIL } from './motion';
import { buildScore } from './score';
import { buildBand } from './scene/band';
import { buildBox } from './scene/box';
import { createMaterials, lidPaper, woodGrain } from './scene/materials';
import { buildRoom } from './scene/room';

export const meta: WorkMeta = {
  id: '0010',
  title: 'Toybox Parade',
  piece: 'Toy March (Omocha no Māchi)',
  composer: 'Jujin Odajima',
  pieceNote: 'Kodomotachi no Uta, Vol. 2 (1923)',
  tagline: 'Nineteen tin soldiers, waiting inside the box.',
  startAction: 'wind the toy box',
};

function create(ctx: WorkSetupContext): WorkInstance {
  const score = buildScore();
  const motion = buildMotion(score);
  const camera = createCamera(score);
  const scene = new Scene();
  scene.background = new Color(0x1b2234);
  const studio = new RoomEnvironment();
  const pmrem = new PMREMGenerator(ctx.renderer);
  const env = pmrem.fromScene(studio, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.5;
  studio.dispose();
  pmrem.dispose();

  const materials = createMaterials();
  const grain = woodGrain();
  materials.walnut.map = grain;
  materials.maple.map = grain;
  const paper = lidPaper();
  const room = buildRoom(materials, grain);
  const box = buildBox(materials, motion, paper);
  const band = buildBand(materials, motion);
  scene.add(room.group, box.group, band.group);

  const ambient = new HemisphereLight(0xf2e2c8, 0x3a3f52, 0.9);
  const fill = new DirectionalLight(0xbfd0ff, 0.55);
  fill.position.set(2.5, 3.2, 3.5);
  const front = new DirectionalLight(0xffe7c4, 0.7);
  front.position.set(0.4, 1.6, 4.0);
  scene.add(ambient, fill, front);
  const setQuality = (quality: QualityProfile) => { room.light.castShadow = quality.shadows; };
  setQuality(ctx.quality);
  let bank: ReturnType<typeof renderSampleBank> | undefined;

  return {
    meta, scene, camera: camera.cam,
    bloom: { strength: 0.12, radius: 0.3, threshold: 1.05 },
    startTime: START_TIME,
    creditsTime: score.end + 2.8,
    endTime: score.end + TAIL,
    async prepareAudio() { bank = renderSampleBank(score.notes); },
    createCues(engine) {
      if (!bank) throw new Error('prepareAudio() must complete first');
      return createCues(engine, bank, score.notes, motion.strikes);
    },
    update({ t, viewport, reducedMotion }) {
      camera.update(t, viewport.aspect, reducedMotion);
      box.update(t);
      band.update(t);
      // 電気スタンドは最初から点いている。始まりと終わりに部屋の照明がゆっくり変わるだけ。
      const swell = smoothstep(START_TIME, -3.5, t) * (1 - 0.6 * smoothstep(score.end + 3.5, score.end + TAIL, t));
      room.light.intensity = 30 * (0.75 + 0.25 * swell);
      front.intensity = 0.45 + 0.35 * swell;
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
      room.dispose();
      grain.dispose();
      paper.dispose();
      env.dispose();
      room.light.dispose();
    },
  };
}

const work: WorkModule = { meta, create };
export default work;
