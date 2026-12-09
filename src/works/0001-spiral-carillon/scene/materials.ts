import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import { register } from '../layout';

/** 作品全体で共有する素材。真鍮・暗い木・ガラスの 3 種を基調にする */
export function createMaterials() {
  return {
    brass: new MeshStandardMaterial({ color: 0xc9a04e, metalness: 1, roughness: 0.3 }),
    darkBrass: new MeshStandardMaterial({ color: 0x8a6a34, metalness: 1, roughness: 0.42 }),
    wood: new MeshStandardMaterial({ color: 0x2e1c13, metalness: 0, roughness: 0.55 }),
    felt: new MeshStandardMaterial({ color: 0x5b1f22, metalness: 0, roughness: 0.95 }),
    /** 台座の漏斗に張ったフェルト */
    funnel: new MeshStandardMaterial({ color: 0x3b1a1c, metalness: 0, roughness: 0.97, side: DoubleSide }),
    /** 溜めの穴の内側 (光の届かない暗がり) */
    pit: new MeshStandardMaterial({ color: 0x060507, metalness: 0, roughness: 1, side: DoubleSide }),
    /** 鉄球 (磨いた鋼) */
    steel: new MeshStandardMaterial({ color: 0xd9dde4, metalness: 1, roughness: 0.14 }),
    /** 装置全体を覆うガラスケース (ごく淡く) */
    casing: new MeshPhysicalMaterial({
      color: 0xe8f0ff,
      metalness: 0,
      roughness: 0.02,
      clearcoat: 1,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      side: DoubleSide,
    }),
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
