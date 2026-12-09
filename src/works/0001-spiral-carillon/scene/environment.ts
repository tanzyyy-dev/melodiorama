import { BackSide, BoxGeometry, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type WebGLRenderer, type WebGLRenderTarget } from 'three';

/**
 * 金属の映り込みに使う環境マップを手続き的に作る。
 * 夜の空気に合わせ、暗い藍色の空・地平線のかすかな暖色・
 * いくつかの柔らかなランプだけの、落ち着いた映り込みにする。
 * (汎用の室内環境では天井照明が白く映り込み、真鍮が白飛びするため)
 */
export function createNightEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const scene = new Scene();
  const domeGeo = new SphereGeometry(10, 32, 16);
  const domeMat = new ShaderMaterial({
    side: BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 zenith = vec3(0.05, 0.07, 0.16);
        vec3 horizon = vec3(0.32, 0.22, 0.16);
        vec3 ground = vec3(0.05, 0.035, 0.03);
        vec3 c = h > 0.0 ? mix(horizon, zenith, pow(smoothstep(0.0, 0.7, h), 0.8))
                         : mix(horizon, ground, smoothstep(0.0, -0.3, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new Mesh(domeGeo, domeMat));

  // 柔らかな暖色のランプ (真鍮に小さなハイライトを作る)
  const lampGeo = new BoxGeometry(1, 1, 1);
  const lamps: [number, number, number, number, number][] = [
    [6, 4, 3, 1.8, 1.6],
    [-5, 3, -5, 1.2, 0.9],
    [2, 7, -6, 2.4, 0.5],
  ];
  const lampMats: MeshBasicMaterial[] = [];
  for (const [x, y, z, size, power] of lamps) {
    const mat = new MeshBasicMaterial({ color: 0xffd9a8 });
    mat.color.multiplyScalar(power);
    lampMats.push(mat);
    const lamp = new Mesh(lampGeo, mat);
    lamp.position.set(x, y, z);
    lamp.scale.setScalar(size);
    lamp.lookAt(0, 0, 0);
    scene.add(lamp);
  }

  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  domeGeo.dispose();
  domeMat.dispose();
  lampGeo.dispose();
  for (const m of lampMats) m.dispose();
  return target;
}
