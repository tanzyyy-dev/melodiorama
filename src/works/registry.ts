import type { WorkModule } from '../core/work';

/**
 * 公開作品の一覧。
 * ・id は 4 桁の数字。一度公開した id は変更・再利用しない。
 * ・load は動的 import にして、選ばれた作品だけを読み込む。
 * 新しい作品は末尾に追加する (docs/WORK_CREATION_GUIDE.md 参照)。
 */
export interface WorkEntry {
  readonly id: string;
  readonly title: string;
  readonly load: () => Promise<WorkModule>;
}

export const WORKS: readonly WorkEntry[] = [
  {
    id: '0001',
    title: 'Spiral Carillon',
    load: () => import('./0001-spiral-carillon/index').then((m) => m.default),
  },
  {
    id: '0002',
    title: 'Lantern Lake',
    load: () => import('./0002-lantern-lake/index').then((m) => m.default),
  },
  {
    id: '0003',
    title: 'Candle Pyramid',
    load: () => import('./0003-candle-pyramid/index').then((m) => m.default),
  },
  {
    id: '0004',
    title: 'Glass Reverie',
    load: () => import('./0004-glass-reverie/index').then((m) => m.default),
  },
  {
    id: '0005',
    title: 'Rolling Minuet',
    load: () => import('./0005-rolling-minuet/index').then((m) => m.default),
  },
  {
    id: '0006',
    title: 'Shuttle Harp',
    load: () => import('./0006-shuttle-harp/index').then((m) => m.default),
  },
  {
    id: '0007',
    title: 'Brass Aviary',
    load: () => import('./0007-brass-aviary/index').then((m) => m.default),
  },
  {
    id: '0008',
    title: 'Facet Engine',
    load: () => import('./0008-facet-engine/index').then((m) => m.default),
  },
  {
    id: '0009',
    title: 'Sakura Automata',
    load: () => import('./0009-sakura-automata/index').then((m) => m.default),
  },
  {
    id: '0010',
    title: 'Toybox Parade',
    load: () => import('./0010-toybox-parade/index').then((m) => m.default),
  },
];
