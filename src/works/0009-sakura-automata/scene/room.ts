import {
  CanvasTexture, BoxGeometry, CatmullRomCurve3, CircleGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Path, PlaneGeometry, PointLight, RepeatWrapping,
  ShaderMaterial, Shape, ShapeGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { mulberry32 } from '../../../core/math';
import { box } from './geometry';
import type { Materials } from './materials';

function weave() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const noise = mulberry32(2959);
  ctx.fillStyle = '#8e815c';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 3) {
    ctx.fillStyle = y % 2 === 0 ? '#a89a6c' : '#625940';
    ctx.globalAlpha = 0.26 + noise() * 0.26;
    ctx.fillRect(0, y, 128, 1);
    for (let x = 0; x < 128; x += 8) {
      ctx.fillStyle = y % 2 === 0 ? '#6f674b' : '#a09366';
      ctx.fillRect(x + (y % 2) * 4, y + 1, 4, 2);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(4, 8);
  texture.anisotropy = 4;
  return texture;
}

function mountShōji(group: Group, x: number, z: number, width: number, m: Materials, paper: MeshStandardMaterial) {
  const bottom = -0.52;
  const top = 3.52;
  box(group, width, top - bottom, 0.051, paper, x, (bottom + top) / 2, z);
  for (let i = 0; i <= 8; i++) {
    const level = bottom + (top - bottom) * i / 8;
    box(group, width + 0.04, i % 4 === 0 ? 0.072 : 0.030, 0.055, m.cedar, x, level, z + 0.041);
  }
  for (let i = 0; i <= 4; i++) {
    const left = x - width / 2 + width * i / 4;
    box(group, i % 4 === 0 ? 0.074 : 0.028, top - bottom, 0.079, m.cedar, left, (bottom + top) / 2, z + 0.045);
  }
}

function buildGarden() {
  const courtyard = new Group();
  const bark = new MeshStandardMaterial({ color: 0x3b2a37, roughness: 1 });
  const branch = (points: readonly (readonly [number, number, number])[], radius: number) => {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const trunk = new Mesh(new TubeGeometry(curve, 18, radius, 7, false), bark);
    courtyard.add(trunk);
    return curve;
  };
  branch([[2.12,-0.67,-4.9],[1.91,0.13,-4.85],[1.76,1.12,-4.78],[1.28,1.77,-4.88],[0.94,2.52,-5.0]], 0.128);
  branch([[1.77,1.02,-4.80],[1.42,1.53,-4.80],[0.69,1.76,-4.88],[0.15,2.05,-4.96]], 0.062);
  const boughs = [
    branch([[1.95,0.29,-4.89],[2.48,1.05,-4.98],[2.36,1.87,-5.03],[2.74,2.66,-5.10]], 0.046),
    branch([[1.45,1.56,-4.92],[0.72,1.67,-4.94],[0.34,2.17,-5.00],[-0.42,2.27,-5.04]], 0.035),
    branch([[1.16,2.04,-4.95],[0.55,2.51,-5.00],[-0.05,2.76,-5.10],[-0.88,2.90,-5.21]], 0.042),
    branch([[1.07,2.23,-5.01],[1.17,2.85,-5.11],[0.41,3.22,-5.23],[-0.07,3.67,-5.31]], 0.045),
    branch([[0.69,1.75,-4.90],[0.34,1.71,-4.93],[-0.20,1.86,-4.97],[-0.69,2.01,-5.10]], 0.022),
    branch([[1.41,1.59,-4.87],[1.77,1.89,-4.96],[2.00,2.43,-5.03],[2.06,3.21,-5.17]], 0.038),
  ];
  const blossomMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.91, emissive: 0x472639, emissiveIntensity: 0.09 });
  const blossoms = new InstancedMesh(new IcosahedronGeometry(1, 1), blossomMat, boughs.length * 54);
  const colors = [0xce7893, 0xe9a5ab, 0xf3c8c3, 0xd7a4ba];
  const noise = mulberry32(80159);
  const stamp = new Object3D();
  const tint = blossomMat.color.clone();
  let index = 0;
  for (const bough of boughs) {
    for (let cluster = 0; cluster < 6; cluster++) {
      const point = bough.getPoint(0.28 + 0.134 * cluster);
      for (let i = 0; i < 9; i++) {
        const a = noise() * Math.PI * 2;
        const s = noise() ** 0.65 * (0.14 + cluster * 0.019);
        stamp.position.set(point.x + s * Math.cos(a), point.y + s * Math.sin(a) * 0.76, point.z + (noise() - 0.5) * 0.35);
        const r = 0.048 + noise() * 0.086;
        stamp.scale.set(r, r * (0.61 + 0.23 * noise()), r * 0.52);
        stamp.rotation.set(noise() * 2, noise() * 4, a);
        stamp.updateMatrix();
        blossoms.setMatrixAt(index, stamp.matrix);
        blossoms.setColorAt(index++, tint.setHex(colors[Math.floor(noise() * colors.length)]));
      }
    }
  }
  courtyard.add(blossoms);
  return courtyard;
}

export function buildRoom(m: Materials) {
  const group = new Group();
  const floorMap = weave();
  const tatami = new MeshStandardMaterial({ map: floorMap, color: 0xa8a07c, roughness: 0.96, metalness: 0 });
  const sash = new MeshStandardMaterial({ color: 0x293f42, roughness: 0.83 });
  const floor = new InstancedMesh(new BoxGeometry(1.739, 0.046, 1.759), tatami, 25);
  const hems = new InstancedMesh(new BoxGeometry(0.043, 0.009, 1.748), sash, 50);
  const tile = new Object3D();
  let matIndex = 0;
  let hemIndex = 0;
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 3; j++) {
    const cx = i * 1.77;
    const cz = j * 1.78;
    tile.rotation.y = 0;
    tile.position.set(cx, -0.57, cz);
    tile.updateMatrix();
    floor.setMatrixAt(matIndex++, tile.matrix);
    for (const side of [-1, 1]) {
      const across = i % 2 !== 0;
      tile.rotation.y = across ? Math.PI / 2 : 0;
      tile.position.set(cx + (across ? 0 : side * 0.846), -0.541, cz + (across ? side * 0.852 : 0));
      tile.updateMatrix();
      hems.setMatrixAt(hemIndex++, tile.matrix);
    }
  }
  floor.receiveShadow = hems.receiveShadow = true;
  group.add(floor, hems);
  box(group, 11.0, 0.18, 12.0, m.cedar, 0, -0.684, 0.80);

  const plaster = new MeshStandardMaterial({ color: 0x303d40, roughness: 0.85, side: DoubleSide });
  const paper = new MeshStandardMaterial({ color: 0xbfad88, roughness: 0.96, emissive: 0x514764, emissiveIntensity: 0.29 });
  const wall = new Shape();
  wall.moveTo(-2.55, -0.55);
  wall.lineTo(2.78, -0.55);
  wall.lineTo(2.78, 6.22);
  wall.lineTo(-2.55, 6.22);
  wall.closePath();
  const aperture = new Path().absarc(0.19, 1.57, 1.51, 0, 2 * Math.PI, true);
  wall.holes.push(aperture);
  const panel = new Mesh(new ShapeGeometry(wall, 50), plaster);
  panel.position.z = -3.22;
  group.add(panel);
  for (const [radius, width, mat] of [[1.52, 0.055, m.rosewood], [1.566, 0.012, m.brass], [1.478, 0.013, m.maple]] as const) {
    const frame = new Mesh(new TorusGeometry(radius, width, 8, 72), mat);
    frame.position.set(0.19, 1.57, -3.172);
    group.add(frame);
  }
  for (const x of [-2.53, 2.77]) box(group, 0.165, 6.96, 0.195, m.cedar, x, 2.95, -3.13);
  for (const y of [-0.49, 3.58, 4.44, 6.14]) box(group, 12.6, 0.14, 0.18, m.cedar, 0, y, -3.12);
  for (const x of [-3.48, 3.70, -5.27, 5.49]) {
    mountShōji(group, x, -3.19, 1.78, m, paper);
    box(group, 1.78, 2.74, 0.060, plaster, x, 4.91, -3.22);
  }
  const transom = new MeshStandardMaterial({ color: 0x172327, roughness: 0.87 });
  box(group, 12.6, 0.71, 0.051, transom, 0, 4.01, -3.174);
  const bars = new InstancedMesh(new BoxGeometry(0.041, 0.71, 0.061), m.rosewood, 59);
  for (let i = -29; i <= 29; i++) {
    tile.rotation.y = 0;
    tile.position.set(0.211 * i, 4.01, -3.12);
    tile.updateMatrix();
    bars.setMatrixAt(i + 29, tile.matrix);
  }
  group.add(bars);

  const sky = new Mesh(new PlaneGeometry(33, 14), new ShaderMaterial({
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        vec3 indigo = vec3(0.09, 0.13, 0.23);
        vec3 dusk = vec3(0.40, 0.26, 0.29);
        float height = smoothstep(0.10, 0.71, vUv.y);
        vec3 color = mix(dusk, indigo, height);
        vec2 halo = (vUv - vec2(0.462, 0.43)) * vec2(2.35, 1.0);
        color += vec3(0.14, 0.085, 0.072) * exp(-length(halo) * 12.0);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.position.set(0, 3.5, -10);
  group.add(sky);
  const moon = new Mesh(new CircleGeometry(0.31, 52), new MeshBasicMaterial({ color: 0xffddba }));
  moon.position.set(-1.23, 2.51, -8.71);
  group.add(moon, buildGarden());

  const lamp = new Group();
  lamp.position.set(-1.74, -0.29, -0.94);
  const shade = new MeshStandardMaterial({ color: 0xf0bf8b, roughness: 0.76, emissive: 0xac5f28, emissiveIntensity: 0.34 });
  box(lamp, 0.33, 0.47, 0.33, shade, 0, 0.30, 0);
  box(lamp, 0.41, 0.051, 0.41, m.lacquer, 0, 0.063, 0);
  box(lamp, 0.41, 0.062, 0.41, m.lacquer, 0, 0.547, 0);
  for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) {
    box(lamp, 0.034, 0.48, 0.034, m.cedar, x, 0.30, z);
  }
  for (const height of [0.21, 0.39]) {
    box(lamp, 0.34, 0.018, 0.023, m.cedar, 0, height, 0.173);
    box(lamp, 0.023, 0.018, 0.34, m.cedar, 0.173, height, 0);
  }
  const light = new PointLight(0xffbf73, 2.4, 6, 2);
  light.position.set(0, 0.45, 0.21);
  lamp.add(light);
  group.add(lamp);
  return { group, floorMap, shade, light };
}
