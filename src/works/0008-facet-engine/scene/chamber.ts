import {
  BackSide, BoxGeometry, CircleGeometry, CylinderGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  ShaderMaterial, SphereGeometry, TorusGeometry,
} from 'three';

export function buildChamber() {
  const group = new Group();
  const dome = new Mesh(new SphereGeometry(29, 32, 16), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDirection;
      void main() {
        vec3 ray = normalize(vDirection);
        float latitude = (ray.y - 0.04) * 4.1;
        float haze = exp(-latitude * latitude);
        float sideLight = 0.5 + 0.5 * dot(ray, normalize(vec3(1.0, 0.3, -0.8)));
        vec3 indigo = vec3(0.014, 0.011, 0.044);
        vec3 plum = vec3(0.077, 0.025, 0.095);
        vec3 color = mix(indigo, plum, haze * (0.35 + 0.65 * sideLight));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  dome.renderOrder = -100;
  group.add(dome);

  const obsidian = new MeshStandardMaterial({ color: 0x221c36, roughness: 0.44, metalness: 0.23 });
  const bronze = new MeshStandardMaterial({ color: 0xa87356, roughness: 0.43, metalness: 0.65 });
  const quartz = new MeshStandardMaterial({ color: 0x57506c, roughness: 0.55, metalness: 0.29 });
  const stone = new MeshStandardMaterial({ color: 0x161122, roughness: 0.78, metalness: 0.03 });
  const floor = new Mesh(new CircleGeometry(19, 48), stone);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.94;
  floor.receiveShadow = true;
  group.add(floor);

  for (const [radius, y, height, color] of [
    [3.02, -2.83, 0.21, obsidian],
    [2.99, -2.717, 0.030, bronze],
    [2.83, -2.61, 0.19, obsidian],
    [2.79, -2.501, 0.031, quartz],
  ] as const) {
    const disc = new Mesh(new CylinderGeometry(radius, radius + 0.07, height, 12), color);
    disc.rotation.y = Math.PI / 12;
    disc.position.y = y;
    disc.castShadow = true;
    disc.receiveShadow = true;
    group.add(disc);
  }

  for (const [radius, sides, material] of [[1.99, 6, bronze], [2.47, 12, bronze], [2.61, 12, quartz], [4.18, 12, quartz],
    [4.44, 12, obsidian], [5.83, 6, obsidian]] as const) {
    const ring = new Mesh(new TorusGeometry(radius, 0.009 + radius * 0.0015, 6, sides), material);
    ring.rotation.set(Math.PI / 2, 0, Math.PI / 12);
    ring.position.y = radius < 3 ? -2.48 : -2.925;
    group.add(ring);
  }

  // 台座の中心を囲う軸受。正面を避け、殻の展開を遮らない三方から支える。
  const support = new CylinderGeometry(0.094, 0.205, 0.75, 4);
  const cap = new CylinderGeometry(0.116, 0.150, 0.083, 4);
  for (const az of [Math.PI * 0.58, Math.PI * 1.16, Math.PI * 1.83]) {
    const x = Math.cos(az) * 1.32;
    const z = Math.sin(az) * 1.32 - 0.33;
    const stand = new Mesh(support, quartz);
    stand.position.set(x, -2.12, z);
    stand.rotation.y = az;
    group.add(stand);
    const end = new Mesh(cap, bronze);
    end.position.set(x, -1.73, z);
    end.rotation.y = az;
    group.add(end);
  }
  const tick = new BoxGeometry(0.018, 0.012, 0.079);
  const major = new InstancedMesh(tick, bronze, 12);
  const minor = new InstancedMesh(tick, quartz, 36);
  const mark = new Object3D();
  let index = 0;
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24;
    mark.position.set(Math.cos(angle) * 2.555, -2.479, Math.sin(angle) * 2.555);
    mark.rotation.y = Math.PI / 2 - angle;
    mark.updateMatrix();
    if (i % 4 === 0) major.setMatrixAt(i / 4, mark.matrix);
    else minor.setMatrixAt(index++, mark.matrix);
  }
  group.add(major, minor);
  return group;
}
