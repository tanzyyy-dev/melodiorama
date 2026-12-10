import {
  BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  COLUMN_R,
  FELT_H,
  FINIAL_R,
  FINIAL_Y,
  TABLE_R,
  TIER_PLATE_T,
  TIER_Y,
  plateRadius,
  type Layout,
} from '../layout';
import type { FairyLights } from './fairyLight';

/**
 * 台: 丸いテーブル、中央の真鍮の柱に付いた 2 段の棚板、鉢を受けるフェルトの輪、
 * 柱の頂上の水晶玉 (妖精の住みか)。
 */
export class Stand {
  readonly group = new Group();
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: MeshStandardMaterial[] = [];

  constructor(layout: Layout, lights: FairyLights) {
    const wood = lights.patch(new MeshStandardMaterial({ color: 0x3a2417, roughness: 0.42, metalness: 0 }), 0.5, 40);
    const plateWood = lights.patch(new MeshStandardMaterial({ color: 0x4a2e1c, roughness: 0.38, metalness: 0 }), 0.5, 40);
    const brass = lights.patch(new MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.3, metalness: 0.85 }), 1.4, 90);
    const felt = lights.patch(new MeshStandardMaterial({ color: 0x1d2f2a, roughness: 0.95, metalness: 0 }));
    this.mats.push(wood, plateWood, brass, felt);

    const add = (geo: BufferGeometry, mat: MeshStandardMaterial) => {
      this.geos.push(geo);
      const m = new Mesh(geo, mat);
      this.group.add(m);
      return m;
    };

    // テーブル: 天板の縁を丸めた円盤と、その下の台脚
    const top = new LatheGeometry(
      [
        new Vector2(0, -0.12),
        new Vector2(TABLE_R - 0.06, -0.12),
        new Vector2(TABLE_R, -0.09),
        new Vector2(TABLE_R + 0.01, -0.05),
        new Vector2(TABLE_R - 0.02, -0.005),
        new Vector2(TABLE_R - 0.05, 0),
        new Vector2(0, 0),
      ],
      128,
    );
    add(top, wood);
    const pedestal = new LatheGeometry(
      [new Vector2(0.0, -2.4), new Vector2(1.1, -2.4), new Vector2(0.95, -2.3), new Vector2(0.3, -1.6), new Vector2(0.24, -0.6), new Vector2(0.5, -0.12), new Vector2(0, -0.12)],
      48,
    );
    add(pedestal, wood);
    // 天板の縁の真鍮の帯
    add(new TorusGeometry(TABLE_R - 0.008, 0.012, 8, 160).rotateX(Math.PI / 2).translate(0, -0.03, 0), brass);

    // 中央の柱 (テーブルから水晶玉の下まで)
    const column = new LatheGeometry(
      [
        new Vector2(0, 0),
        new Vector2(COLUMN_R * 2.2, 0),
        new Vector2(COLUMN_R * 1.6, 0.05),
        new Vector2(COLUMN_R, 0.12),
        new Vector2(COLUMN_R, FINIAL_Y - 0.28),
        new Vector2(COLUMN_R * 0.55, FINIAL_Y - 0.12),
        new Vector2(COLUMN_R * 0.35, FINIAL_Y - FINIAL_R + 0.005),
        new Vector2(0, FINIAL_Y - FINIAL_R + 0.005),
      ],
      32,
    );
    add(column, brass);

    // 棚板 (木の円盤と、縁の真鍮の帯、柱との継ぎ目の座金)
    for (const ring of [1, 2] as const) {
      const r = plateRadius(layout, ring);
      const y = TIER_Y[ring];
      add(new CylinderGeometry(r, r, TIER_PLATE_T, 96).translate(0, y, 0), plateWood);
      add(new TorusGeometry(r, TIER_PLATE_T * 0.55, 8, 120).rotateX(Math.PI / 2).translate(0, y, 0), brass);
      add(
        new LatheGeometry(
          [new Vector2(COLUMN_R, y - 0.09), new Vector2(COLUMN_R * 1.9, y - TIER_PLATE_T / 2), new Vector2(COLUMN_R * 1.9, y + TIER_PLATE_T / 2 + 0.02), new Vector2(COLUMN_R, y + TIER_PLATE_T / 2 + 0.05)],
          32,
        ),
        brass,
      );
    }

    // 鉢を受けるフェルトの輪
    const felts: BufferGeometry[] = [];
    for (const g of layout.glasses) {
      if (g.kind !== 'bowl') continue;
      felts.push(new TorusGeometry(g.radius * 0.5, FELT_H * 0.55, 8, 40).rotateX(Math.PI / 2).translate(g.x, g.standY + FELT_H * 0.5, g.z));
    }
    add(mergeGeometries(felts), felt);
    for (const f of felts) f.dispose();

    // 水晶玉の受け座
    add(new SphereGeometry(FINIAL_R * 0.45, 16, 8).translate(0, FINIAL_Y - FINIAL_R, 0), brass);
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
