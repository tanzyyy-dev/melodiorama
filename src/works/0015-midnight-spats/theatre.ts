import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { layout } from './dance';

function paint(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function cloth() {
  // 照明の入る緞帳を縫い目ごとに描く。両端に向かって影を濃くする。
  return paint(1024, 1024, (g) => {
    for (let x = 0; x < 1024; x++) {
      const a = x * 0.159 + 0.72 * Math.sin(0.069 * x);
      const f = (Math.sin(a) * 0.32 + 0.5 + 0.18 * Math.cos(a * 2 + 0.8)) * (0.84 + 0.16 * Math.cos(x * 0.052));
      g.fillStyle = 'rgb(' + [16 + 112 * f, 6 + 9 * f, 21 + 31 * f].join(',') + ')';
      g.fillRect(x, 0, 1, 1024);
    }
    const grad = g.createRadialGradient(512, 455, 50, 512, 455, 450);
    grad.addColorStop(0, '#fc834334');
    grad.addColorStop(1, '#090519');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 5; i++) {
      const y = 239 - i * 13;
      g.beginPath();
      g.moveTo(240, y - 74);
      g.quadraticCurveTo(512, y + 86, 784, y - 74);
      g.lineWidth = i === 0 ? 4 : 9;
      g.strokeStyle = i === 0 ? '#d88c39' : '#2d071996';
      g.stroke();
    }
  });
}

function enamel() {
  return paint(1024, 256, (g) => {
    const gold = g.createLinearGradient(0, 0, 0, 256);
    ['#874f22', '#ffde87', '#a67436', '#f2b956', '#6f3618'].forEach((s, i) => gold.addColorStop(i / 4, s));
    g.fillStyle = '#111c2e';
    g.fillRect(0, 0, 1024, 256);
    for (const y of [5, 19, 226, 244]) {
      g.fillStyle = gold;
      g.fillRect(0, y, 1024, 8);
    }
    g.save();
    g.translate(512, 212);
    for (let i = -10; i <= 10; i++) {
      g.save();
      g.rotate(i * 0.14);
      const h = i % 2 === 0 ? 173 : 132;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-7, -h + 22);
      g.lineTo(0, -h);
      g.lineTo(7, -h + 22);
      g.closePath();
      g.fillStyle = gold;
      g.fill();
      g.restore();
    }
    g.restore();
    for (const x of [44, 980, 212, 812]) {
      g.fillStyle = gold;
      g.beginPath();
      g.moveTo(x - 18, 124);
      g.lineTo(x, 86);
      g.lineTo(x + 18, 124);
      g.lineTo(x, 162);
      g.fill();
    }
    for (const y of [64, 124, 184]) for (const x of [0, 748]) g.fillRect(x, y, 276, 4);
    for (const x of [128, 896]) {
      const lamp = g.createRadialGradient(x, 124, 6, x, 124, 90);
      lamp.addColorStop(0, '#ffffdb');
      lamp.addColorStop(0.3, '#ffd373');
      lamp.addColorStop(0.37, '#ffd36489');
      lamp.addColorStop(1, '#ff8a0900');
      g.fillStyle = lamp;
      g.fillRect(x - 90, 34, 180, 180);
    }
  });
}

export function floorArt() {
  const wood = paint(512, 512, (g) => {
    for (let i = 0; i < 16; i++) {
      g.fillStyle = ['#794132', '#73332a', '#703028', '#693334', '#84432c'][i % 5];
      g.fillRect(0, 32 * i, 512, 32);
      g.fillStyle = '#331220a6';
      g.fillRect(0, 32 * i, 512, 2);
      for (let j = 1; j < 6; j++) {
        g.fillStyle = '#ffb18218';
        g.fillRect((i * 111 + j * 83) % 475, 32 * i + 5 * j, 90, 1);
      }
    }
    const halo = g.createRadialGradient(256, 256, 60, 256, 256, 328);
    halo.addColorStop(0, '#feab4b80');
    halo.addColorStop(1, '#110a1fd9');
    g.fillStyle = halo;
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#f8b352';
    for (const r of [211, 216, 236]) {
      g.beginPath();
      g.arc(256, 256, r, 0, Math.PI * 2);
      g.lineWidth = r === 216 ? 4 : 2;
      g.stroke();
    }
    g.translate(256, 256);
    for (let i = 0; i < 64; i++) {
      g.fillStyle = '#f8b352';
      g.fillRect(-1, 219, 2, 14);
      g.rotate(Math.PI / 32);
    }
  });
  const flare = paint(256, 256, (g) => {
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 127);
    grad.addColorStop(0, '#fcf2ba');
    grad.addColorStop(0.66, '#fe9318a4');
    grad.addColorStop(1, '#ff340000');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    g.translate(128, 128);
    for (let i = 0; i < 28; i++) {
      g.rotate(Math.PI / 14);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-4, 85);
      g.lineTo(0, i % 2 ? 120 : 97);
      g.lineTo(4, 85);
      g.closePath();
      g.fillStyle = '#ffefabcf';
      g.fill();
    }
  });
  const shade = paint(128, 128, (g) => {
    const c = g.createRadialGradient(64, 64, 15, 64, 64, 64);
    c.addColorStop(0, '#09011aff');
    c.addColorStop(1, '#09011a00');
    g.fillStyle = c;
    g.fillRect(0, 0, 128, 128);
  });
  return { wood, flare, shade, cloth: cloth(), front: enamel() };
}

export function setPiece(narrow: boolean, art: ReturnType<typeof floorArt>) {
  const floor = layout(narrow);
  const group = new Group();
  const { width, depth, h, w, tiers, cols } = floor;
  const navy = new MeshLambertMaterial({ color: 0x131328 });
  const gold = new MeshLambertMaterial({ color: 0xf9af51 });
  const stripe = new MeshBasicMaterial({ map: art.front });
  const panel = new MeshLambertMaterial({ map: art.wood });
  const velvet = new MeshBasicMaterial({ map: art.cloth });
  const curtain = new Mesh(new PlaneGeometry(width * 2.45, width * 2.45), velvet);
  curtain.position.set(0, tiers[0].y - 0.45, tiers[0].z - depth / 2 - 0.19);
  group.add(curtain);
  for (const { y, z } of tiers) {
    const drop = y === tiers[tiers.length - 1].y ? 0.73 : h;
    const base = new Mesh(new BoxGeometry(width, drop, depth), navy);
    base.position.set(0, y - drop / 2, z);
    group.add(base);
    for (let i = 0; i < cols; i++) {
      const x = w * (i - (cols - 1) / 2);
      const plate = new Mesh(new PlaneGeometry(w, depth), panel);
      plate.rotation.x = -Math.PI / 2;
      plate.position.set(x, y + 0.009, z);
      group.add(plate);
      const inlay = new Mesh(new PlaneGeometry(w, 0.68), stripe);
      inlay.position.set(x, y - 0.36, z + depth / 2 + 0.01);
      group.add(inlay);
    }
    if (drop === h) {
      const pleats = new PlaneGeometry(width, 0.88);
      const uv = pleats.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.22 + uv.getX(i) * 0.56, 0.45 + 0.11 * uv.getY(i));
      const backdrop = new Mesh(pleats, velvet);
      backdrop.position.set(0, y - 1.14, z + depth / 2 + 0.006);
      group.add(backdrop);
    }
    for (const side of [-1, 1]) {
      const edge = new Mesh(new BoxGeometry(0.075, 0.08, depth), gold);
      edge.position.set(side * (width / 2 - 0.125), y, z);
      group.add(edge);
      const line = new Mesh(new BoxGeometry(width, 0.025, 0.022), gold);
      line.position.set(0, y - 0.36 + side * 0.34, z + depth / 2 + 0.015);
      group.add(line);
    }
  }
  return { group, floor };
}
