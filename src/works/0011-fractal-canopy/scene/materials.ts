import { CanvasTexture, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../../core/math';

export function createMaterials() {
  return {
    /** 磨いた青銅の板 */
    plate: new MeshStandardMaterial({ color: 0xc28f4c, roughness: 0.42, metalness: 1 }),
    /** 鋳物の幹と枝 (古びた青銅) */
    bark: new MeshStandardMaterial({ color: 0x6e5236, roughness: 0.5, metalness: 0.85 }),
    brass: new MeshStandardMaterial({ color: 0xc49a55, roughness: 0.3, metalness: 0.9 }),
    darkBrass: new MeshStandardMaterial({ color: 0x8a6a3c, roughness: 0.38, metalness: 0.85 }),
    steel: new MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.25, metalness: 0.9 }),
    iron: new MeshStandardMaterial({ color: 0x34363a, roughness: 0.5, metalness: 0.7 }),
    felt: new MeshStandardMaterial({ color: 0x5d2a2e, roughness: 0.95 }),
    walnut: new MeshStandardMaterial({ color: 0x4a2f20, roughness: 0.5, metalness: 0.03 }),
    stone: new MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.85, metalness: 0 }),
    cord: new MeshStandardMaterial({ color: 0xd8c9a6, roughness: 0.9 }),
    glass: new MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.035, depthWrite: false,
    }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

/** 石の敷石 (目地のある四角い石) を手続き的に生成 */
export function flagstones(seed: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const noise = mulberry32(seed);
  ctx.fillStyle = '#3c3a37';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const g = 170 + Math.floor(noise() * 40);
      ctx.fillStyle = `rgb(${g}, ${g - 4}, ${g - 10})`;
      const x = col * 64 + (row % 2) * 32;
      ctx.fillRect(x + 2, row * 64 + 2, 60, 60);
      ctx.fillRect(x + 2 - 256, row * 64 + 2, 60, 60);
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(80, 76, 70, ${noise() * 0.18})`;
        ctx.fillRect(x + 2 + noise() * 56, row * 64 + 2 + noise() * 56, 2 + noise() * 6, 2 + noise() * 6);
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 木目を手続き的に生成 */
export function grainTexture(seed: number, base: string, lines: readonly string[], count: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const noise = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < count; i++) {
    const y = noise() * 128;
    const bend = noise() * 8 - 4;
    ctx.strokeStyle = lines[i % lines.length];
    ctx.globalAlpha = 0.2 + noise() * 0.35;
    ctx.lineWidth = 0.5 + noise() * 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + bend, 170, y - bend, 256, y + bend * 0.5);
    ctx.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
