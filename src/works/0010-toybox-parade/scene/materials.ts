import { CanvasTexture, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../../core/math';

/** 音板の色 (おもちゃの鉄琴らしく、音名ごとに塗り分けた鋼板) */
export const GLOCK_PAINT = [0xd8433a, 0xe9873a, 0xeccb48, 0x6fb352, 0x3f9fc8, 0x4d62b8, 0x8a58b0, 0xd8433a, 0xe9873a];

export function createMaterials() {
  const paint = (color: number, roughness = 0.38) => new MeshStandardMaterial({ color, roughness, metalness: 0.08 });
  return {
    boxRed: paint(0x9e2a2b, 0.42),
    boxCream: paint(0xeee0bf, 0.5),
    boxBlue: paint(0x27406f, 0.44),
    gold: new MeshStandardMaterial({ color: 0xd2a54f, roughness: 0.3, metalness: 0.85 }),
    brass: new MeshStandardMaterial({ color: 0xbf9150, roughness: 0.34, metalness: 0.8 }),
    steel: new MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.22, metalness: 0.92 }),
    aluminium: new MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.3, metalness: 0.85 }),
    iron: new MeshStandardMaterial({ color: 0x3d4146, roughness: 0.45, metalness: 0.65 }),
    maple: new MeshStandardMaterial({ color: 0xc99a62, roughness: 0.55, metalness: 0.02 }),
    walnut: new MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.5, metalness: 0.03 }),
    table: new MeshStandardMaterial({ color: 0x7b5236, roughness: 0.6, metalness: 0.02 }),
    felt: new MeshStandardMaterial({ color: 0x7a2733, roughness: 0.95 }),
    feltGreen: new MeshStandardMaterial({ color: 0x2f5b3c, roughness: 0.95 }),
    glass: new MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false,
    }),
    coatRed: paint(0xc0262b, 0.36),
    coatBlue: paint(0x234f9a, 0.36),
    white: paint(0xf2eee4, 0.42),
    black: paint(0x17171b, 0.3),
    skin: paint(0xf2cfae, 0.55),
    cheek: paint(0xe8857f, 0.6),
    malletHead: paint(0xe9dcc0, 0.7),
    malletDark: paint(0x7a2733, 0.7),
    bars: GLOCK_PAINT.map((c) => new MeshStandardMaterial({ color: c, roughness: 0.26, metalness: 0.55 })),
    pennants: [0xd8433a, 0xeccb48, 0x3f9fc8, 0x6fb352].map((c) => paint(c, 0.7)),
    wall: paint(0x3d4a63, 0.85),
    shade: new MeshStandardMaterial({
      color: 0xf3dfb5, roughness: 0.8, emissive: 0xffc777, emissiveIntensity: 0.55, side: 2,
    }),
    bulb: new MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe2a8, emissiveIntensity: 2.2 }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

/** 木目を手続き的に生成 (色は材質ごとに付ける) */
export function woodGrain() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const noise = mulberry32(1923);
  ctx.fillStyle = '#e8ded0';
  ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 64; i++) {
    const y = noise() * 128;
    const bend = noise() * 6 - 3;
    ctx.strokeStyle = i % 3 === 0 ? '#a08a72' : '#cdbca6';
    ctx.globalAlpha = 0.25 + noise() * 0.4;
    ctx.lineWidth = 0.5 + noise() * 1.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(80, y + bend, 170, y - bend, 256, y);
    ctx.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

/** ふたの内側に貼った紙の絵 (星と菱形の模様) */
export function lidPaper() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#20345e';
  ctx.fillRect(0, 0, 512, 256);
  const colors = ['#d8433a', '#eccb48', '#3f9fc8', '#6fb352', '#e9873a'];
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const x = 16 + i * 32;
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x + 14, 36);
    ctx.lineTo(x, 54);
    ctx.lineTo(x - 14, 36);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, 202);
    ctx.lineTo(x + 14, 220);
    ctx.lineTo(x, 238);
    ctx.lineTo(x - 14, 220);
    ctx.fill();
  }
  const star = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? r : r * 0.45;
      ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  };
  const noise = mulberry32(7);
  ctx.fillStyle = '#f2e3b3';
  for (let i = 0; i < 26; i++) star(30 + noise() * 452, 70 + noise() * 116, 4 + noise() * 7);
  ctx.fillStyle = '#eccb48';
  star(256, 128, 34);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
