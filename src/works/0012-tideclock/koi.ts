import { DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { smoothstep } from '../../core/math';
import { dot, gild, paint, tau } from './lacquer';
import { orbit } from './motion';

function scales(blue: boolean) {
  return paint(1024, 384, (c) => {
    const ink = blue ? '#06649b' : '#d7280c';
    c.fillStyle = '#fff5da';
    c.fillRect(0, 0, 1024, 384);
    c.fillStyle = ink;
    c.fill(new Path2D('M0 112 Q94 19 208 70 T394 92 Q479 126 431 283 T218 267 Q90 305 0 217Z'));
    c.fill(
      new Path2D(
        'M440 0 Q516 219 653 190 T827 0 M619 384 Q503 318 541 208 T729 317 L812 384 M823 384 Q723 120 930 0 H1024 V384Z',
      ),
    );
    for (const [x, y, r] of [
      [382, 61, 53],
      [709, 153, 62],
      [543, 369, 88],
      [866, 341, 42],
    ]) {
      dot(c, x, y, r, '#102340');
    }
    c.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 10; j++) {
        const x = 290 + i * 32,
          y = j * 45 - (i % 2) * 22;
        c.strokeStyle = '#672e2773';
        c.beginPath();
        c.arc(x, y, 32, -0.8, 0.8);
        c.stroke();
        c.strokeStyle = '#ffdc8dbd';
        c.beginPath();
        c.arc(x - 2, y, 31, -0.75, 0.7);
        c.stroke();
      }
    }
    const g = c.createLinearGradient(0, 0, 0, 384);
    ['#241328da', '#954b3645', '#ffffff35', '#ffeaab50', '#ffffff12', '#2f1325e8'].forEach((s, i) =>
      g.addColorStop(i / 5, s),
    );
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 384);
    c.strokeStyle = gild(c, 330);
    c.lineWidth = 7;
    c.strokeRect(0, 0, 1024, 384);
    for (const y of [54, 330]) {
      dot(c, 124, y, 29, '#301314');
      dot(c, 124, y, 25, '#ffcc63');
      dot(c, 122, y, 18, '#041125');
      dot(c, 115, y - 6, 7, '#ffffff');
    }
    c.stroke(new Path2D('M232 0 Q373 192 232 384'));
    for (let i = 0; i < 8; i++)
      dot(c, 190 + Math.sin((i * tau) / 8) * 38, 192 + Math.cos((i * tau) / 8) * 38, 6, '#ffea9d');
    dot(c, 190, 192, 20, '#ffda6d');
  });
}

function silk(blue: boolean) {
  return paint(512, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, blue ? '#008fb4' : '#cd2717');
    g.addColorStop(0.5, blue ? '#30cddde0' : '#ff622ace');
    g.addColorStop(1, '#fff7cfa8');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    for (let j = 0; j <= 32; j++) {
      c.fillStyle = j % 4 ? '#fff5de70' : '#ffc964';
      c.fillRect(0, j * 8 - 1, 512, j % 4 ? 1 : 3);
    }
    c.lineWidth = 8;
    c.strokeStyle = '#ffe198';
    c.strokeRect(0, 0, 512, 256);
  });
}

// 背骨に沿った距離、左右のひれ条、深さで各曲面を定義する。
export function koi(blue: boolean) {
  const group = new Group();
  const body = new MeshBasicMaterial({ map: scales(blue), side: DoubleSide });
  const fin = new MeshBasicMaterial({ map: silk(blue), side: DoubleSide, transparent: true, depthWrite: false });
  const surfaces: Array<(phase: number, pulse: number, retreat: number) => void> = [];
  type Shape = (u: number, v: number, phase: number, pulse: number) => [number, number, number];
  function surface(material: MeshBasicMaterial, shape: Shape, rows = 12) {
    const geo = new PlaneGeometry(1, 1, 48, rows);
    const mesh = new Mesh(geo, material);
    mesh.frustumCulled = false;
    group.add(mesh);
    const p = geo.getAttribute('position');
    surfaces.push((phase, pulse, retreat) => {
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= 48; i++) {
          const [s, w, z] = shape(i / 48, (2 * j) / rows - 1, phase, pulse);
          const bend = 0.46 * (s / 6) ** 1.55 * Math.sin(phase - 1.48 * s);
          const radius = orbit + w + bend;
          const angle = -s / orbit;
          p.setXYZ(j * 49 + i, radius * Math.cos(angle), radius * Math.sin(angle) - retreat * (1 - s / 6), z);
        }
      p.needsUpdate = true;
    });
  }
  surface(
    body,
    (u, v, _phase, pulse) => {
      const width = 0.59 * Math.sqrt(1 - (1 - u) ** 10) * (1 - 0.84 * smoothstep(0.25, 1, u));
      const arch = width * Math.sqrt(1 - v * v);
      return [u * 3.92, v * width, 0.22 + arch * (0.78 + 0.12 * pulse)];
    },
    28,
  );
  surface(fin, (u, v, phase) => [3.62 + u * 1.36, v * (0.08 + 0.42 * u) + 0.1 * u * Math.sin(phase - 7), 0.226]);
  for (const side of [-1, 1]) {
    // 分かれた尾びれ。先端の波は胸びれの一拍後に届く
    surface(fin, (u, v, phase) => {
      const s = 3.6 + u * (1.94 + 0.53 * v + 0.1 * Math.sin(v * 7));
      const w =
        side * (0.026 + 0.047 * v + u * (0.53 + 0.43 * v) + 0.09 * Math.sin(u * Math.PI)) +
        0.16 * u * Math.sin(phase - s * 1.7);
      return [s, w, 0.236 + 0.12 * u * Math.sin(phase - s + v * 4)];
    });
    for (const root of [1.15, 2.49]) {
      const size = root < 2 ? 1 : 0.62;
      surface(fin, (u, v, phase, pulse) => {
        const fan = Math.sin(u * Math.PI * 0.79);
        const s = root + size * u * (1.38 - 0.36 * v - 0.16 * v * v);
        const w = side * (size * (0.34 + fan * (0.71 + 0.32 * v + 0.12 * pulse + 0.1 * Math.sin(phase - root))));
        return [s, w, 0.19 + 0.11 * Math.sin(u * 5 + phase) * u];
      });
    }
    surface(fin, (u, v) => [0.08 + 0.58 * u, side * (0.14 + 0.51 * Math.sin(2 * u)) + 0.013 * v, 0.28], 2);
  }
  return {
    group,
    update(phase: number, pulse: number, retreat: number) {
      for (const draw of surfaces) draw(phase, pulse, retreat);
    },
  };
}
