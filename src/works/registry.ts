import type { WorkModule } from '../core/work';

/**
 * 公開作品の一覧。
 * ・id は 4 桁の数字。一度公開した id は変更・再利用しない。
 * ・load は動的 import にして、選ばれた作品だけを読み込む。
 * ・piece / composer は作品を読み込まずにセレクタへ並べるための写し。
 * 新しい作品は末尾に追加し、サムネイル (public/thumbs/NNNN.jpg) を scripts/thumbnails.mjs で作る
 * (docs/WORK_CREATION_GUIDE.md 参照)。
 */
export interface WorkEntry {
  readonly id: string;
  readonly title: string;
  /** セレクタに出す楽曲名と作曲者 (作品の meta と同じ。単体テストで一致を確かめる) */
  readonly piece: string;
  readonly composer: string;
  readonly load: () => Promise<WorkModule>;
}

export const WORKS: readonly WorkEntry[] = [
  {
    id: '0001',
    title: 'Spiral Carillon',
    piece: 'Prelude in C major, BWV 846',
    composer: 'Johann Sebastian Bach',
    load: () => import('./0001-spiral-carillon/index').then((m) => m.default),
  },
  {
    id: '0002',
    title: 'Lantern Lake',
    piece: 'Gymnopédie No. 1',
    composer: 'Erik Satie',
    load: () => import('./0002-lantern-lake/index').then((m) => m.default),
  },
  {
    id: '0003',
    title: 'Candle Pyramid',
    piece: 'Stille Nacht (Silent Night)',
    composer: 'Franz Xaver Gruber',
    load: () => import('./0003-candle-pyramid/index').then((m) => m.default),
  },
  {
    id: '0004',
    title: 'Glass Reverie',
    piece: 'Träumerei',
    composer: 'Robert Schumann',
    load: () => import('./0004-glass-reverie/index').then((m) => m.default),
  },
  {
    id: '0005',
    title: 'Rolling Minuet',
    piece: 'Minuet in G major, BWV Anh. 114',
    composer: 'Christian Petzold (attr.)',
    load: () => import('./0005-rolling-minuet/index').then((m) => m.default),
  },
  {
    id: '0006',
    title: 'Shuttle Harp',
    piece: 'Für Elise (Bagatelle in A minor), WoO 59',
    composer: 'Ludwig van Beethoven',
    load: () => import('./0006-shuttle-harp/index').then((m) => m.default),
  },
  {
    id: '0007',
    title: 'Brass Aviary',
    piece: 'Rondo alla turca, K. 331',
    composer: 'Wolfgang Amadeus Mozart',
    load: () => import('./0007-brass-aviary/index').then((m) => m.default),
  },
  {
    id: '0008',
    title: 'Facet Engine',
    piece: 'In the Hall of the Mountain King, Op. 46 No. 4',
    composer: 'Edvard Grieg',
    load: () => import('./0008-facet-engine/index').then((m) => m.default),
  },
  {
    id: '0009',
    title: 'Sakura Automata',
    piece: 'Sakura Sakura',
    composer: 'Traditional Japanese melody',
    load: () => import('./0009-sakura-automata/index').then((m) => m.default),
  },
  {
    id: '0010',
    title: 'Toybox Parade',
    piece: 'Toy March (Omocha no Māchi)',
    composer: 'Jujin Odajima',
    load: () => import('./0010-toybox-parade/index').then((m) => m.default),
  },
  {
    id: '0011',
    title: 'Fractal Canopy',
    piece: 'Canon in D',
    composer: 'Johann Pachelbel',
    load: () => import('./0011-fractal-canopy/index').then((m) => m.default),
  },
  {
    id: '0012',
    title: 'Tideclock',
    piece: 'Invention in C major, BWV 772',
    composer: 'Johann Sebastian Bach',
    load: () => import('./0012-tideclock/index').then((m) => m.default),
  },
  {
    id: '0013',
    title: 'Medusa Choir',
    piece: 'Prelude in E minor, Op. 28 No. 4',
    composer: 'Frédéric Chopin',
    load: () => import('./0013-medusa-choir/index').then((m) => m.default),
  },
  {
    id: '0014',
    title: 'Rose Relay',
    piece: 'Es ist ein Ros’ entsprungen',
    composer: 'Traditional · Michael Praetorius',
    load: () => import('./0014-rose-relay/index').then((m) => m.default),
  },
  {
    id: '0015',
    title: 'Midnight Spats',
    piece: 'The Entertainer',
    composer: 'Scott Joplin',
    load: () => import('./0015-midnight-spats/index').then((m) => m.default),
  },
];
