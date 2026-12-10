import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../../core/math';

export function createMaterials() {
  return {
    lacquer: new MeshStandardMaterial({ color: 0x211b22, roughness: 0.24, metalness: 0.15 }),
    rim: new MeshStandardMaterial({ color: 0x733132, roughness: 0.42, metalness: 0.11 }),
    cedar: new MeshStandardMaterial({ color: 0x543323, roughness: 0.52, metalness: 0.03 }),
    rosewood: new MeshStandardMaterial({ color: 0x422421, roughness: 0.40, metalness: 0.06 }),
    paulownia: new MeshStandardMaterial({ color: 0xa36c41, roughness: 0.50, metalness: 0.03 }),
    maple: new MeshStandardMaterial({ color: 0xc89658, roughness: 0.48, metalness: 0.06 }),
    skin: new MeshStandardMaterial({ color: 0xe3ca91, roughness: 0.68, metalness: 0.03 }),
    ivory: new MeshStandardMaterial({ color: 0xf4dbac, roughness: 0.45, metalness: 0.04 }),
    brass: new MeshStandardMaterial({ color: 0xc49254, roughness: 0.37, metalness: 0.74 }),
    iron: new MeshStandardMaterial({ color: 0x414a4a, roughness: 0.41, metalness: 0.64 }),
    felt: new MeshStandardMaterial({ color: 0x74313d, roughness: 0.97 }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

/** 桐の細い通直木理を手続き的に生成。色は木地ごとの材質で付ける。 */
export function woodGrain() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const noise = mulberry32(9061);
  ctx.fillStyle = '#e6ded1';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 76; i++) {
    const x = noise() * 128;
    const curve = noise() * 1.9 - 0.95;
    ctx.strokeStyle = i % 4 === 0 ? '#947c67' : '#cebdab';
    ctx.globalAlpha = 0.20 + noise() * 0.36;
    ctx.lineWidth = 0.33 + noise() * 0.68;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x - curve, 58, x + curve * 1.4, 188, x, 256);
    ctx.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
