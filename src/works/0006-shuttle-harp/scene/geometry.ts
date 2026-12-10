import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/** 折れ線に沿った管 (断面は正多角形)。曲がり方が急でも捻れないよう、平行移動の枠で断面を運ぶ */
export function tubeAlong(points: readonly Vector3[], radius: number, radial = 8): BufferGeometry {
  const n = points.length;
  const pos = new Float32Array(n * (radial + 1) * 3);
  const nor = new Float32Array(n * (radial + 1) * 3);
  const idx: number[] = [];
  const T = new Vector3();
  const prevT = new Vector3();
  const N = new Vector3();
  const B = new Vector3();
  const tmp = new Vector3();
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    T.subVectors(b, a).normalize();
    if (i === 0) {
      tmp.set(0, 1, 0);
      if (Math.abs(T.dot(tmp)) > 0.9) tmp.set(1, 0, 0);
      N.crossVectors(T, tmp).normalize();
    } else {
      // 平行移動: 前の枠の N を、接線の変化に合わせて回す
      const axis = tmp.crossVectors(prevT, T);
      const s = axis.length();
      if (s > 1e-8) {
        axis.divideScalar(s);
        const ang = Math.atan2(s, prevT.dot(T));
        N.applyAxisAngle(axis, ang);
      }
      N.addScaledVector(T, -N.dot(T)).normalize();
    }
    B.crossVectors(T, N);
    prevT.copy(T);
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      const k = (i * (radial + 1) + j) * 3;
      const nx = N.x * c + B.x * sn;
      const ny = N.y * c + B.y * sn;
      const nz = N.z * c + B.z * sn;
      pos[k] = points[i].x + nx * radius;
      pos[k + 1] = points[i].y + ny * radius;
      pos[k + 2] = points[i].z + nz * radius;
      nor[k] = nx;
      nor[k + 1] = ny;
      nor[k + 2] = nz;
    }
    if (i > 0) {
      for (let j = 0; j < radial; j++) {
        const p = (i - 1) * (radial + 1) + j;
        const q = i * (radial + 1) + j;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** 複数のジオメトリを 1 つにまとめる (位置・法線・添字だけ) */
export function mergeSimple(geos: BufferGeometry[]): BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const g of geos) {
    nv += g.getAttribute('position').count;
    ni += g.index ? g.index.count : g.getAttribute('position').count;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const idx = new Uint32Array(ni);
  let ov = 0;
  let oi = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const nr = g.getAttribute('normal');
    pos.set(p.array as Float32Array, ov * 3);
    nor.set(nr.array as Float32Array, ov * 3);
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) idx[oi + i] = src[i] + ov;
      oi += src.length;
    } else {
      for (let i = 0; i < p.count; i++) idx[oi + i] = ov + i;
      oi += p.count;
    }
    ov += p.count;
    g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  out.setIndex(new BufferAttribute(idx, 1));
  return out;
}

