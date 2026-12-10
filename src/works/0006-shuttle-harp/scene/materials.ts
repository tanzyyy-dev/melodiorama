import { DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';

/** 作品全体で共有する素材: 楓の胴、唐檜の共鳴板、金箔の柱頭、真鍮の機構、フェルト、革、紙、ガラス */
export function createMaterials() {
  return {
    maple: new MeshStandardMaterial({ color: 0x8a5a32, metalness: 0, roughness: 0.42 }),
    walnut: new MeshStandardMaterial({ color: 0x3b2416, metalness: 0, roughness: 0.55 }),
    spruce: new MeshStandardMaterial({ color: 0xd9b88a, metalness: 0, roughness: 0.6 }),
    gilt: new MeshStandardMaterial({ color: 0xe0b25a, metalness: 1, roughness: 0.3 }),
    brass: new MeshStandardMaterial({ color: 0xd4ad5c, metalness: 1, roughness: 0.36 }),
    steel: new MeshStandardMaterial({ color: 0xaeb3ba, metalness: 1, roughness: 0.45 }),
    iron: new MeshStandardMaterial({ color: 0x26272b, metalness: 0.7, roughness: 0.5 }),
    felt: new MeshStandardMaterial({ color: 0x7a1f24, metalness: 0, roughness: 0.95 }),
    leather: new MeshStandardMaterial({ color: 0x5a3020, metalness: 0, roughness: 0.8 }),
    cord: new MeshStandardMaterial({ color: 0x2c2620, metalness: 0, roughness: 0.9 }),
    paper: new MeshStandardMaterial({ color: 0xe8dcc0, metalness: 0, roughness: 0.9, side: DoubleSide }),
    hole: new MeshStandardMaterial({ color: 0x120d08, metalness: 0, roughness: 1 }),
    glass: new MeshPhysicalMaterial({
      color: 0xe6f2ff,
      metalness: 0,
      roughness: 0.05,
      clearcoat: 1,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;
