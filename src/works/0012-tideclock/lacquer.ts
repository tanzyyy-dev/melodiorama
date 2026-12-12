import { CanvasTexture, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../core/math';

export const tau = Math.PI * 2;
type Brush = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;

export function paint(w: number, h: number, draw: (c: Brush) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

export function dot(c: Brush, x: number, y: number, r: number, color: Ink) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

function ring(c: Brush, r: number, color: Ink, width = 1) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.arc(0, 0, r, 0, tau);
  c.stroke();
}

export function gild(c: Brush, r: number) {
  const g = c.createLinearGradient(-r, -r * 0.6, r, r * 0.6);
  ['#7c3a18', '#ffdd83', '#b56a28', '#fff3b5', '#aa5924', '#ffce67', '#85491e'].forEach((s, i) =>
    g.addColorStop(i / 6, s),
  );
  return g;
}

// 青金石の地。長辺にも模様が続くよう文字盤の外側まで描く。
export function sea() {
  return paint(2048, 2048, (c) => {
    c.translate(1024, 1024);
    const rng = mulberry32(772);
    c.fillStyle = '#041224';
    c.fillRect(-1024, -1024, 2048, 2048);
    for (let i = 0; i < 950; i++) {
      const a = rng() * tau;
      const r = 230 + rng() * 900;
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r;
      const size = 20 + rng() * 165;
      const g = c.createRadialGradient(x, y, 0, x, y, size);
      g.addColorStop(0, i % 3 ? '#057b8220' : '#3456a329');
      g.addColorStop(1, '#051b3200');
      dot(c, x, y, size, g);
    }
    for (let i = 0; i < 46000; i++) {
      const x = rng() * 2048 - 1024,
        y = rng() * 2048 - 1024;
      dot(c, x, y, 0.35 + rng() ** 8 * 1.55, i % 9 ? '#79cbe02e' : '#ffd486b0');
    }
    for (let j = 0; j < 2; j++) {
      c.rotate(Math.PI);
      for (let i = 0; i < 55; i++) {
        c.strokeStyle = i % 8 ? '#68c3bb35' : '#e6bd7270';
        c.lineWidth = 0.85;
        c.beginPath();
        c.moveTo(-1100, i * 8 - 300);
        c.bezierCurveTo(-270, 690 + i * 5, -480, 290 - i * 6, 260, 620 + i * 7);
        c.bezierCurveTo(630, 780 + i * 7, 820, 370 + i * 10, 1050, 260 + i * 10);
        c.stroke();
      }
    }
  });
}

export function dial() {
  return paint(1536, 1536, (c) => {
    c.translate(768, 768);
    c.scale(1.536, 1.536);
    const gold = gild(c, 450);
    const g = c.createRadialGradient(0, 0, 15, 0, 0, 485);
    ['#021523', '#0f4c56', '#021122', '#072637', '#020817', '#0d4051', '#00132a00'].forEach((s, i) =>
      g.addColorStop(i / 6, s),
    );
    dot(c, 0, 0, 485, g);
    for (let i = 0; i < 18; i++) ring(c, 208 + 10 * i, '#339bb547', 0.7);
    for (const r of [168, 174, 194, 200, 392, 396, 420, 425, 449, 456]) ring(c, r, gold, r === 425 ? 4 : 1);
    for (let i = 0; i < 240; i++) {
      c.rotate(tau / 240);
      c.fillStyle = i % 5 ? '#dca96299' : '#ffe6a1';
      c.fillRect(-0.7, 400, 1.4, i % 5 ? 6 : 16);
      if (i % 5 === 0) {
        dot(c, 0, 435, 3, '#ffc877');
        dot(c, 0, 185, 2.4, '#ffd783');
      }
      if (i % 10 === 0) {
        c.strokeStyle = '#eab360';
        c.lineWidth = 1;
        c.stroke(new Path2D('M-58 446 Q-20 446 0 426 Q20 446 58 446 M-8 449 L0 432 L8 449'));
        c.fillStyle = '#ffe3a1';
        c.fill(new Path2D('M0 376 L4 397 L0 407 L-4 397Z'));
      }
    }
    const rng = mulberry32(1723);
    for (let i = 0; i < 6900; i++) {
      const a = rng() * tau,
        r = Math.sqrt(rng()) * 450;
      dot(c, Math.cos(a) * r, Math.sin(a) * r, rng() * 1.3, i % 5 ? '#34aebe47' : '#ffdf8999');
    }
  });
}

export function rose() {
  return paint(768, 768, (c) => {
    c.translate(384, 384);
    c.scale(2, 2);
    const gold = gild(c, 150);
    for (let i = 0; i < 48; i++) {
      c.rotate(tau / 48);
      c.fillStyle = gold;
      c.fillRect(-4, 145, 8, 14);
    }
    dot(c, 0, 0, 148, '#062538');
    for (const r of [144, 147, 132, 61, 53]) ring(c, r, gold, 2);
    for (let i = 0; i < 24; i++) {
      c.rotate(tau / 24);
      c.lineWidth = 1.3;
      c.strokeStyle = '#ffd895';
      c.stroke(new Path2D('M0 48 Q-34 97 0 130 Q34 97 0 48'));
      c.fillStyle = i % 2 ? '#308789' : '#d58237';
      c.fill(new Path2D('M0 69 Q-14 106 0 121 Q14 106 0 69'));
      dot(c, 0, 138, 2, '#ffdb94');
    }
    dot(c, 0, 0, 50, gold);
    dot(c, 0, 0, 45, '#031b2b');
    const gem = c.createRadialGradient(-15, -20, 0, 0, 0, 42);
    ['#fffcdc', '#fbb453', '#e55221', '#6c201b', '#ffc85c'].forEach((s, i) => gem.addColorStop(i / 4, s));
    dot(c, 0, 0, 40, gem);
  });
}

// 一小節を刻む七宝の花弁
export function petal() {
  return paint(128, 512, (c) => {
    const path = new Path2D('M64 510 C68 300 -61 172 64 4 C189 172 60 300 64 510Z');
    const g = c.createLinearGradient(0, 0, 128, 0);
    ['#092a4a', '#0e999a', '#f4d887', '#087984', '#001a39'].forEach((s, i) => g.addColorStop(i / 4, s));
    c.fillStyle = g;
    c.fill(path);
    c.strokeStyle = '#ffe092';
    c.lineWidth = 5;
    c.stroke(path);
    dot(c, 64, 111, 24, '#ffd073');
    dot(c, 64, 111, 17, '#bd3615');
  });
}
