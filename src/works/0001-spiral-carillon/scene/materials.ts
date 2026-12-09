import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import { pitchHue, register } from '../layout';

/** 作品全体で共有する素材。真鍮・暗い木・ガラスの 3 種を基調にする */
export function createMaterials() {
  return {
    brass: new MeshStandardMaterial({ color: 0xc9a04e, metalness: 1, roughness: 0.3 }),
    darkBrass: new MeshStandardMaterial({ color: 0x8a6a34, metalness: 1, roughness: 0.42 }),
    wood: new MeshStandardMaterial({ color: 0x2e1c13, metalness: 0, roughness: 0.55 }),
    felt: new MeshStandardMaterial({ color: 0x5b1f22, metalness: 0, roughness: 0.95 }),
    glass: new MeshPhysicalMaterial({
      color: 0xd8ecff,
      metalness: 0,
      roughness: 0.04,
      clearcoat: 1,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;

/** バーの金属色: 低音は銅、中音は真鍮、高音は銀へ */
export function barColor(midi: number): Color {
  const r = register(midi);
  const copper = new Color(0xb4683a);
  const brass = new Color(0xd2ac58);
  const silver = new Color(0xdcdde6);
  return r < 0.5 ? copper.lerp(brass, r * 2) : brass.lerp(silver, (r - 0.5) * 2);
}

/** 打たれたバーが放つ光の色 (五度圏の色相) */
export function glowColor(midi: number): Color {
  return new Color().setHSL(pitchHue(midi), 0.75, 0.58);
}
