import {
  BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, Shape, ExtrudeGeometry,
} from 'three';
import { smoothstep } from '../../../core/math';
import { lastIndexAtOrBefore } from '../../../core/timeline/types';
import {
  KOTO_BACK, KOTO_FRONT, KOTO_PLUCK_Z, KOTO_STRING_Y, KOTO_X, KOTO_Z, pluckAt, pushAt, type buildPlan,
} from '../motion';
import { board, box, cylinder } from './geometry';
import type { Materials } from './materials';

export function buildKoto(m: Materials, strings: ReturnType<typeof buildPlan>['koto']) {
  const group = new Group();
  group.position.set(KOTO_X, 0, KOTO_Z);
  group.rotation.y = 0.22;
  const body = new Mesh(board(0.92, 2.48, 0.168, 0.16, 0.021), m.paulownia);
  body.rotation.x = -Math.PI / 2;
  body.position.y = 0.208;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  for (const z of [-0.87, 0.89]) {
    box(group, 0.81, 0.091, 0.21, m.rosewood, 0, 0.078, z);
    box(group, 0.93, 0.022, 0.34, m.lacquer, 0, 0.041, z);
  }
  for (const z of [KOTO_BACK, KOTO_FRONT]) {
    box(group, 0.84, 0.065, 0.125, m.lacquer, 0, 0.311, z);
    box(group, 0.82, 0.016, 0.024, m.ivory, 0, KOTO_STRING_Y - 0.010, z);
    box(group, 0.79, 0.029, 0.024, m.brass, 0, 0.295, z + Math.sign(z) * 0.056);
  }
  for (const side of [-1, 1]) {
    box(group, 0.034, 0.011, 2.12, m.maple, side * 0.425, 0.303, 0);
    box(group, 0.048, 0.16, 0.055, m.rosewood, side * 0.45, 0.396, KOTO_PLUCK_Z + 0.055);
  }
  cylinder(group, 0.010, 0.91, m.brass, 0, 0.474, KOTO_PLUCK_Z + 0.060, 12, 'x');
  cylinder(group, 0.011, 0.91, m.iron, 0, 0.427, KOTO_PLUCK_Z + 0.097, 12, 'x');

  const bridgeProfile = new Shape();
  bridgeProfile.moveTo(-0.026, 0);
  bridgeProfile.lineTo(-0.018, 0.020);
  bridgeProfile.lineTo(-0.007, 0.073);
  bridgeProfile.lineTo(0.007, 0.073);
  bridgeProfile.lineTo(0.019, 0.017);
  bridgeProfile.lineTo(0.026, 0);
  bridgeProfile.closePath();
  const bridgeGeo = new ExtrudeGeometry(bridgeProfile, { depth: 0.018, bevelEnabled: false });
  const silk = new LineBasicMaterial({ color: 0xf9d9a1 });
  const rendered = strings.map((string) => {
    const koma = new Mesh(bridgeGeo, m.ivory);
    koma.position.set(string.x, KOTO_STRING_Y - 0.073, string.bridge - 0.009);
    koma.castShadow = true;
    group.add(koma);
    const positions = new Float32BufferAttribute(new Float32Array(12 * 3), 3);
    const line = new Line(new BufferGeometry().setAttribute('position', positions), silk);
    line.frustumCulled = false;
    group.add(line);
    const plectrum = new Group();
    box(plectrum, 0.025, 0.062, 0.031, m.brass, 0, 0.042, 0.019);
    box(plectrum, 0.025, 0.017, 0.037, m.ivory);
    cylinder(plectrum, 0.017, 0.020, m.iron, 0, 0.084, 0.060, 10, 'x');
    group.add(plectrum);
    const pusher = string.midi === 83 ? new Group() : null;
    if (pusher) {
      const z = string.bridge - 0.19;
      cylinder(group, 0.022, 0.182, m.rosewood, string.x + 0.072, 0.414, z, 12);
      box(group, 0.082, 0.019, 0.035, m.brass, string.x + 0.044, 0.505, z);
      box(pusher, 0.016, 0.097, 0.021, m.brass, 0, 0.047, 0);
      cylinder(pusher, 0.018, 0.016, m.ivory, 0, -0.009, 0, 12);
      group.add(pusher);
    }
    return { string, positions, plectrum, pusher };
  });

  return {
    group,
    update(t: number) {
      for (const { string, positions, plectrum, pusher } of rendered) {
        const pose = pluckAt(string, t);
        plectrum.position.set(string.x + pose.side, KOTO_STRING_Y + pose.lift, KOTO_PLUCK_Z);
        plectrum.rotation.z = -pose.side * 7;
        const depth = pushAt(string, t);
        const inside = string.bridge - 0.19;
        const coda = pusher ? 0.055 * depth : 0;
        if (pusher) pusher.position.set(string.x, KOTO_STRING_Y + 0.059 - depth * 0.100, inside);

        const note = string.notes[lastIndexAtOrBefore(string.times, t)];
        const age = note ? t - note.time : Infinity;
        const impulse = note && age < 1.3 ? note.velocity * smoothstep(0, 0.014, age) * Math.exp(-age * 4.1) *
          Math.sin(2 * Math.PI * (13 + string.midi * 0.07) * age) * 0.012 : 0;
        positions.setXYZ(0, string.x, KOTO_STRING_Y, KOTO_BACK);
        positions.setXYZ(1, string.x, KOTO_STRING_Y - coda, inside);
        for (let i = 0; i <= 9; i++) {
          const u = i / 9;
          positions.setXYZ(i + 2, string.x + impulse * Math.sin(Math.PI * u),
            KOTO_STRING_Y, string.bridge + (KOTO_FRONT - string.bridge) * u);
        }
        positions.needsUpdate = true;
      }
    },
  };
}
