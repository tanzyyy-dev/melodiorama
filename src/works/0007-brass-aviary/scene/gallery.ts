import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry } from 'three';
import { Parts } from './model';

export function buildGallery() {
  const room = new Group();
  const parts = new Parts();
  const grout = new MeshStandardMaterial({ color: 0x554741, roughness: 0.88 });
  const tiles = [0x997059, 0x86604f, 0x9b785f, 0x825c4c].map((color) =>
    new MeshStandardMaterial({ color, roughness: 0.69 }));
  const ivory = new MeshStandardMaterial({ color: 0xa28466, roughness: 0.79 });
  const stone = new MeshStandardMaterial({ color: 0x59473e, roughness: 0.84 });
  const inset = new MeshStandardMaterial({ color: 0x342923, roughness: 0.88 });
  const panel = new MeshStandardMaterial({ color: 0x665047, roughness: 0.82 });
  const border = new MeshStandardMaterial({ color: 0x32625e, roughness: 0.65 });
  parts.box(grout, 0, -0.071, 1, 32, 0.12, 28);
  for (let i = -11; i <= 11; i++) for (let j = -6; j <= 14; j++) {
    const tint = ((i * i + 7 * j * j + i * j) % tiles.length + tiles.length) % tiles.length;
    parts.box(tiles[tint], i * 0.69, -0.022, j * 0.69, 0.677, 0.039, 0.677);
  }
  // タイルの額縁。小口の菱形は床の装飾。
  for (const side of [-1, 1]) {
    parts.box(border, side * 2.41, -0.001, 0, 0.16, 0.01, 4.02);
    parts.box(border, 0, -0.001, side * 2.00, 4.82, 0.01, 0.16);
    parts.box(ivory, side * 2.30, 0.001, 0, 0.031, 0.008, 4.12);
    parts.box(ivory, 0, 0.001, side * 1.89, 4.65, 0.008, 0.031);
    for (let i = -7; i <= 7; i++) {
      const diamond = new BoxGeometry(0.065, 0.009, 0.065).rotateY(Math.PI / 4);
      parts.piece(ivory, diamond, 0.31 * i, 0.006, side * 2);
    }
  }

  parts.box(stone, 0, 4.2, -4.65, 30, 8.4, 0.3);
  parts.box(inset, 0, 0.46, -4.47, 30, 0.87, 0.14);
  parts.box(ivory, 0, 0.91, -4.39, 30, 0.085, 0.20);
  parts.box(stone, 0, 1.01, -4.40, 30, 0.12, 0.15);
  for (const x of [-8.8, -4.4, 0, 4.4, 8.8]) {
    const niche = new Shape();
    niche.moveTo(-1.77, 0.94);
    niche.lineTo(1.77, 0.94);
    niche.lineTo(1.77, 3.94);
    niche.absellipse(0, 3.94, 1.77, 1.38, 0, Math.PI, false, 0);
    niche.closePath();
    parts.piece(panel, new ShapeGeometry(niche, 24), x, 0, -4.447);
    for (const dx of [-0.92, 0, 0.92]) parts.box(stone, x + dx, 2.40, -4.416, 0.017, 2.87, 0.029);
    for (const side of [-1, 1]) {
      parts.box(ivory, x + side * 1.81, 2.46, -4.345, 0.15, 2.91, 0.19);
      parts.box(stone, x + side * 1.81, 1.1, -4.32, 0.25, 0.23, 0.22);
      parts.box(ivory, x + side * 1.81, 3.91, -4.32, 0.25, 0.12, 0.22);
    }
    const arch = Array.from({ length: 25 }, (_, i) => {
      const a = Math.PI * i / 24;
      return [x + 1.81 * Math.cos(a), 3.94 + 1.40 * Math.sin(a), -4.35] as const;
    });
    parts.tube(ivory, 0.089, arch);
    parts.tube(inset, 0.024, arch.map(([x, y, z]) => [x, y - 0.103, z + 0.042]));
  }
  parts.attach(room, false);
  for (const mesh of room.children) mesh.receiveShadow = true;
  // 接地影は影マップが無効な描画品質でも残す。
  const contact = new Mesh(new PlaneGeometry(5.3, 3.0), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        vec2 p = abs(vUv * 2.0 - 1.0);
        float falloff = length(pow(p, vec2(2.8)));
        gl_FragColor = vec4(0.08, 0.048, 0.035, 0.52 * (1.0 - smoothstep(0.18, 0.96, falloff)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0.15, 0.014, -0.12);
  room.add(contact);
  return room;
}
