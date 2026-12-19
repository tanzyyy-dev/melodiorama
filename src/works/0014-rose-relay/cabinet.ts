import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HALF_WIDTH, HEIGHTS, POLE, PRONG_X, WIDTH, type makeRanks } from './forks';

const steel = 0xd8e2eb;
const gold = 0xdfac59;
const brass = 0x9c6024;
const copper = 0xc16c3f;
const base = 0.57;

// 木地に彫った薔薇と唐草。照明がなくても読めるよう、葉の中央に細い象嵌を置く。
function marquetry(voice: number, h: number, rank: ReturnType<typeof makeRanks>[number]) {
  const c = document.createElement('canvas');
  c.width = 1344;
  c.height = Math.round(h * 200);
  const g = c.getContext('2d')!;
  const wood = g.createLinearGradient(0, 0, 0, c.height);
  wood.addColorStop(0, '#25120d');
  wood.addColorStop(.15, '#703722');
  wood.addColorStop(.8, '#4b291f');
  wood.addColorStop(1, '#24110c');
  g.fillStyle = wood;
  g.fillRect(0, 0, c.width, c.height);
  for (let j = 0; j < c.height; j += 2) {
    g.beginPath();
    for (let i = 0; i <= c.width; i += 12) {
      g.lineTo(i, j + 3*Math.sin(i/71 + j/24) + Math.sin(i/19 + j/5));
    }
    g.strokeStyle = j % 6 ? '#280e0755' : '#dc96652e';
    g.stroke();
  }
  g.fillStyle = ['#173f3a','#562033','#18334a','#2c4036'][voice];
  g.fillRect(32, 32, c.width-64, c.height-64);
  const shade = g.createLinearGradient(0, 32, 0, c.height);
  shade.addColorStop(0, '#00000088');
  shade.addColorStop(.43, '#00000011');
  shade.addColorStop(1, '#00000090');
  g.fillStyle = shade;
  g.fillRect(32, 32, c.width-64, c.height-64);
  // 落ち影を静止した固定台ごとに焼き込み、凹みの底に青黒いエナメルを敷く。
  for (const {x,length} of rank) {
    g.save();
    g.translate(c.width/2+200*x,c.height);
    const y = -200*(length+base+.055);
    g.shadowBlur = 12;
    g.shadowColor = '#000d';
    g.shadowOffsetX = 5;
    g.shadowOffsetY = 7;
    g.fillStyle = '#040409a6';
    g.strokeStyle = '#e39e524e';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(-42,y,84,-92-y,29);
    g.fill(); g.stroke();
    g.restore();
  }
  g.translate(c.width/2, c.height/2);
  for (const side of [-1,1]) {
    g.save();
    g.scale(side,1);
    for (let k = 0; k < 6; k++) {
      const x = k * 108;
      const y = -c.height/2 + 54;
      g.strokeStyle = '#c8924a';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x,y);
      g.bezierCurveTo(x+40,y+35,x+68,y-35,x+108,y);
      g.stroke();
      for (const a of [-1,1]) {
        g.save();
        g.translate(x+35, y+10);
        g.rotate(a*.66);
        g.fillStyle = '#b88447';
        g.beginPath();
        g.ellipse(13,0,13,4,0,0,Math.PI*2);
        g.fill(); g.restore();
      }
      g.fillStyle = '#ecbb71';
      g.beginPath(); g.arc(x,y,3,0,Math.PI*2); g.fill();
    }
    g.restore();
  }
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function haloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(48,48,0,48,48,48);
  g.addColorStop(0,'#fffbd9');
  g.addColorStop(.18,'#ffaf42ad');
  g.addColorStop(.38,'#ff6b1234');
  g.addColorStop(1,'#e6530000');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,96,96);
  return new CanvasTexture(canvas);
}

export function cabinet(rank: ReturnType<typeof makeRanks>[number], voice: number, environment: CanvasTexture) {
  const group = new Group();
  const h = HEIGHTS[voice];
  const cover = marquetry(voice,h,rank);
  const halo = haloTexture();
  const casing = new Mesh(new RoundedBoxGeometry(WIDTH,h,.35,2,.062),
    new MeshLambertMaterial({ map: cover }));
  casing.position.set(0,h/2,-.175);
  group.add(casing);

  const batches = new Map<number, BufferGeometry[]>();
  function part(color: number, shape: BufferGeometry, x: number, y: number, z: number, angle = 0) {
    const items = batches.get(color) ?? [];
    const geom = shape.index ? shape.toNonIndexed() : shape;
    if (geom !== shape) shape.dispose();
    items.push(geom.rotateZ(angle).translate(x,y,z));
    batches.set(color,items);
  }
  const rod = (color: number, x: number, y: number, z: number, w: number, height: number, depth: number) =>
    part(color, new BoxGeometry(w,height,depth),x,y,z);
  const ring = (color: number, x: number, y: number, z: number, radius: number, thick: number) =>
    part(color, new TorusGeometry(radius,thick,6,radius < .2 ? 16 : 28),x,y,z);
  const boss = (color: number, x: number, y: number, z: number, radius: number) =>
    part(color, new SphereGeometry(radius,8,5).scale(1,1,.51),x,y,z);

  // 箱の端の打ち出し飾り。音域の狭い声部ほど薔薇の彫り物を大きく取る。
  for (const side of [-1,1]) {
    const railX = side*(WIDTH/2-.14);
    rod(gold, railX,h/2,.014,.028,h-.25,.032);
    rod(gold, 0,side < 0 ? .135 : h-.135,.014, WIDTH-.25,.028,.032);
    for (const y of [.14,h-.14]) {
      boss(brass,railX,y,.035,.083);
      boss(gold,railX,y,.073,.039);
    }
    const outside = rank.at(-1)!.x + .27;
    const r = Math.min(.45, (WIDTH/2-.21-outside)*.47);
    const x = side*(outside+.07+r);
    const y = h*.53;
    ring(brass,x,y,.044,r,.021);
    ring(gold,x,y,.072,r*.88,.013);
    for (let j = 0; j < 10; j++) {
      const a = j * Math.PI / 5;
      part(j%2 ? 0xc22a3d : 0xf16a56,
        new SphereGeometry(1,12,8).scale(r*.19,r*.38,.061),
        x-r*.42*Math.sin(a),y+r*.42*Math.cos(a),.102,a+.38);
    }
    boss(gold,x,y,.16,r*.26);
  }
  rod(brass,0,.457,.084,WIDTH-.36,.072,.12);
  rod(gold,0,.476,.144,WIDTH-.36,.017,.012);

  const prong = new CylinderGeometry(HALF_WIDTH,HALF_WIDTH,1,10,12).translate(0,.5,0);
  const offsets = new InstancedBufferAttribute(new Float32Array(2*rank.length),1);
  prong.setAttribute('displacement',offsets);
  const metal = new MeshStandardMaterial({ color: steel, metalness: .73, roughness: .21 });
  // 小さな自作の環境画像を粗さに応じた mip レベルから読む。
  // 端末ごとに大きな HDR 環境マップを焼く待ち時間を避ける。
  const reflectWindows: MeshStandardMaterial['onBeforeCompile'] = shader => {
    shader.uniforms.windows = { value: environment };
    shader.fragmentShader = 'uniform sampler2D windows;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 ray = reflect(-normalize(vViewPosition), normal);
       vec2 uvRoom = equirectUv(transformDirectionByInverseViewMatrix(ray, viewMatrix));
       outgoingLight += .78 * material.specularColorBlended *
         textureLod(windows, uvRoom, roughnessFactor * 11.).rgb;
       #include <opaque_fragment>`,
    );
  };
  metal.onBeforeCompile = (shader,renderer) => {
    reflectWindows(shader,renderer);
    shader.vertexShader = 'attribute float displacement;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed.x += displacement * .5 * position.y * position.y * (3. - position.y);`,
    );
  };
  const prongs = new InstancedMesh(prong, metal, 2*rank.length);
  const bulbs = new InstancedMesh(new SphereGeometry(.102,12,8),
    new MeshBasicMaterial(),rank.length);
  const reflections = new InstancedMesh(new PlaneGeometry(.87,.87),
    new MeshBasicMaterial({ map: halo, transparent: true, blending: AdditiveBlending, depthWrite: false }),rank.length);
  group.add(prongs,bulbs,reflections);
  const transform = new Matrix4();
  const color = new Color();
  rank.forEach(({ x, length }, i) => {
    // 固定台、コの字の根元、箱の背面から伸びる鉄心と巻線。
    rod(brass,x,.494,.19,.17,.09,.175);
    rod(steel,x,base-.032,.221,2*(PRONG_X+HALF_WIDTH),.064,.085);
    for (const j of [0,1]) {
      const side = j ? 1 : -1;
      prongs.setMatrixAt(2*i+j,transform.makeScale(1,length,1).setPosition(x+side*PRONG_X,base,.221));
    }
    const coil = base + .72 * length;
    rod(brass,x,coil,.105,.076,.081,.21);
    part(copper,new CylinderGeometry(.048,.048,.158,14),x,coil,.221);
    for (let j = -3; j <= 3; j++) {
      part(j===-3 || j===3 ? gold : copper,
        new CylinderGeometry(POLE,POLE,.014,8),x,coil+j*.025,.221);
    }
    // 円形の端子覆いと、吊り元まで続く真鍮のリード線。
    for (const side of [-1,1]) {
      rod(copper,x+side*.041,base+length*.36,.034,.012,length*.72,.022);
      boss(gold,x+side*.202,.285,.04,.026);
    }
    ring(brass,x,.289,.038,.125,.04);
    ring(gold,x,.289,.091,.106,.015);
    bulbs.setMatrixAt(i,transform.makeScale(1,1,.7).setPosition(x,.289,.082));
    reflections.setMatrixAt(i,transform.makeTranslation(x,.289,.168));
    // 縦の空押し縁と、鋼の背後のくぼみ。
    for (const side of [-1,1]) {
      rod(brass,x+side*.215,.54+length/2,.012,.014,length+.12,.016);
      boss(gold,x+side*.215,.60+length,.019,.026);
    }
  });
  for (const [tint, geometries] of batches) {
    const finish = new MeshStandardMaterial({
      color: tint, metalness: tint === steel ? .78 : tint === gold ? .68 : .45, roughness: .29,
    });
    finish.onBeforeCompile = reflectWindows;
    group.add(new Mesh(mergeGeometries(geometries),finish));
    for (const piece of geometries) piece.dispose();
  }
  return {
    group,
    update(t: number, bloom: boolean) {
      rank.forEach((fork,i) => {
        const { tip, lamp } = fork.at(t);
        offsets.setX(2*i,tip);
        offsets.setX(2*i+1,-tip);
        bulbs.setColorAt(i,color.setRGB(.076 + lamp*3.5, .018 + lamp*1.48, .008 + lamp*.39));
        reflections.setColorAt(i,color.setScalar(lamp*(bloom ? .68 : 1.12)));
      });
      offsets.needsUpdate = true;
      bulbs.instanceColor!.needsUpdate = reflections.instanceColor!.needsUpdate = true;
    },
    dispose() {
      cover.dispose();
      halo.dispose();
      group.traverse(o => {
        if (o instanceof Mesh) {
          if (o instanceof InstancedMesh) o.dispose();
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    },
  };
}
