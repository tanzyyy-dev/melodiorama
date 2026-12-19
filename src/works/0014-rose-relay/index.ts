import {
  BoxGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera,
  CanvasTexture, Scene, SRGBColorSpace,
} from 'three';
import { smoothstep } from '../../core/math';
import { fitDistance, splineAt } from '../../core/render/framing';
import type { WorkModule } from '../../core/work';
import { cabinet } from './cabinet';
import { makeRanks, rackLayout } from './forks';
import { createCues, renderSampleBank } from './instrument';
import { buildScore } from './score';

export const meta = {
  id: '0014',
  title: 'Rose Relay',
  piece: 'Es ist ein Ros’ entsprungen',
  composer: 'Traditional · Michael Praetorius',
  pieceNote: 'Musae Sioniae VI, No. 53 (1609)',
  tagline: 'Four rows of steel, one winter rose.',
  startAction: 'switch on the coils',
};

const work: WorkModule = {
  meta,
  create(ctx) {
    const score = buildScore();
    const scene = new Scene();
    const camera = new PerspectiveCamera(37,1,.1,70);
    // 縦長の窓と対面の灯具を映り込み用の小さな緯度経度画像に描く。
    const surface = document.createElement('canvas');
    surface.width = 256;
    surface.height = 128;
    const g = surface.getContext('2d')!;
    const gradient = g.createLinearGradient(0,0,0,128);
    gradient.addColorStop(0,'#172133');
    gradient.addColorStop(.44,'#837977');
    gradient.addColorStop(.59,'#302023');
    gradient.addColorStop(1,'#794128');
    g.fillStyle = gradient;
    g.fillRect(0,0,256,128);
    for (const x of [14,30,87,142,153,188,210,219,246]) {
      g.fillStyle = x > 193 ? '#ffe2af' : '#ddefff';
      g.fillRect(x,29,7,53);
    }
    const env = new CanvasTexture(surface);
    env.colorSpace = SRGBColorSpace;
    scene.background = new Color(0x0b0810);
    const key = new DirectionalLight(0xffe4c3,2);
    key.position.set(-5,3,3);
    const edge = new DirectionalLight(0x9db9ff,1.3);
    edge.position.set(5,1,1);
    const wall = new Mesh(new BoxGeometry(60,60,.3),new MeshLambertMaterial({color:0x201723}));
    wall.position.z = -.50;
    scene.add(key,edge,wall,new HemisphereLight(0xcad9fc,0x824024,.55));
    const racks = makeRanks(score.notes).map((r,i) => cabinet(r,i,env));
    for (const r of racks) scene.add(r.group);
    const times = [-3, ...[0,20,40,60,80,98,116,132,140].map(score.time)];
    let quality = ctx.quality;
    let bank: Awaited<ReturnType<typeof renderSampleBank>> | undefined;
    return {
      meta, scene, camera, startTime: -3, creditsTime: score.end + 1.5, endTime: score.end + 5,
      bloom: { strength: .37, radius: .35, threshold: .87 },
      async prepareAudio() { bank = await renderSampleBank(score.notes); },
      createCues(engine) {
        if (!bank) throw new Error('The tuning forks are not ready');
        return createCues(engine,bank,score.notes);
      },
      update({ t, reducedMotion, viewport: { aspect } }) {
        const wide = aspect > 1.35;
        const { banks, width, height } = rackLayout(wide);
        racks.forEach((r,i) => {
          r.group.position.set(banks[i].x,banks[i].y,0);
          r.update(t,quality.bloom);
        });
        const yaw = reducedMotion ? 0 : splineAt(times,[0,0,.12,.04,-.15,-.1,.11,.08,-.03,0],t);
        const tilt = reducedMotion ? 0 : splineAt(times,[0,0,.08,-.06,.04,.1,-.06,-.09,0,0],t);
        const zoom = reducedMotion ? 1 : splineAt(times,[1,.98,.97,.99,.95,.98,.95,.98,.97,1],t);
        const d = fitDistance({ width: width*1.11, height: height*1.14, aspect, fovDeg: camera.fov, depth:.45 })*zoom;
        camera.aspect = aspect;
        camera.position.set(d*Math.sin(yaw),d*Math.sin(tilt),d*Math.cos(yaw));
        camera.lookAt(0,0,0);
        camera.updateProjectionMatrix();
        key.intensity = 1.2 + 1.3*smoothstep(-3,0,t)*(1-smoothstep(score.end,score.end+2,t));
      },
      setQuality(q) { quality = q; },
      dispose() {
        for (const r of racks) r.dispose();
        wall.material.dispose();
        wall.geometry.dispose();
        env.dispose();
      },
    };
  },
};

export default work;
