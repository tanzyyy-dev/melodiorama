import { DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';

/** 作品全体で共有する素材: 真鍮の音板、鋼のレールと球、樫の台、黒い鉄の骨組み、ガラスの管 */
export function createMaterials() {
  return {
    brass: new MeshStandardMaterial({ color: 0xd4ad5c, metalness: 1, roughness: 0.42 }),
    bronze: new MeshStandardMaterial({ color: 0xa9774a, metalness: 1, roughness: 0.34 }),
    steel: new MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: 0.12 }),
    rail: new MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.25 }),
    iron: new MeshStandardMaterial({ color: 0x2a2b30, metalness: 0.7, roughness: 0.5 }),
    oak: new MeshStandardMaterial({ color: 0x3a2618, metalness: 0, roughness: 0.75 }),
    felt: new MeshStandardMaterial({ color: 0x23402f, metalness: 0, roughness: 0.96, side: DoubleSide }),
    pit: new MeshStandardMaterial({ color: 0x050505, metalness: 0, roughness: 1, side: DoubleSide }),
    glass: new MeshPhysicalMaterial({
      color: 0xe6f2ff,
      metalness: 0,
      roughness: 0.05,
      clearcoat: 1,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;
