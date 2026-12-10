import { Vector3, type MeshStandardMaterial } from 'three';
import type { Choreography } from '../choreography';

/**
 * 妖精の光で照らす。
 * この世界の光源は妖精だけ (と、ごく弱い夜の明かり)。妖精の明るさはグラスの響きと同じ式なので、
 * こすっているグラスのまわりのテーブル・台・水面・ガラスの映り込みが、音と同じように明るくなる。
 *
 * three.js の点光源を妖精の数だけ置くと携帯端末で重いため、シェーダの中で直接計算する
 * (拡散反射と、ガラス・水・真鍮の鏡面反射のハイライト)。
 */
export const FAIRY_LIGHT_GLSL = /* glsl */ `
  uniform vec3 uFairyPos[FAIRY_COUNT];
  uniform vec3 uFairyCol[FAIRY_COUNT];
  // 距離による減衰 (近くでは飽和させる)
  float fairyFalloff(float d2) {
    return 0.09 / (0.09 + d2);
  }
  vec3 fairyDiffuse(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < FAIRY_COUNT; i++) {
      vec3 d = uFairyPos[i] - p;
      float d2 = dot(d, d);
      float ndl = max(dot(n, d * inversesqrt(d2 + 1e-6)), 0.0) * 0.8 + 0.2;
      sum += uFairyCol[i] * fairyFalloff(d2) * ndl;
    }
    return sum;
  }
  vec3 fairySpecular(vec3 p, vec3 n, vec3 v, float shininess) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < FAIRY_COUNT; i++) {
      vec3 d = uFairyPos[i] - p;
      float d2 = dot(d, d);
      vec3 l = d * inversesqrt(d2 + 1e-6);
      vec3 h = normalize(l + v);
      float s = pow(max(dot(n, h), 0.0), shininess);
      sum += uFairyCol[i] * s * (0.12 / (0.12 + d2));
    }
    return sum;
  }
`;

export class FairyLights {
  readonly count: number;
  readonly uniforms: { uFairyPos: { value: Vector3[] }; uFairyCol: { value: Vector3[] } };
  private readonly colors: Vector3[];

  constructor(private readonly choreo: Choreography) {
    this.count = choreo.fairies.length;
    this.uniforms = {
      uFairyPos: { value: choreo.fairies.map(() => new Vector3(0, -100, 0)) },
      uFairyCol: { value: choreo.fairies.map(() => new Vector3()) },
    };
    this.colors = choreo.fairies.map((f) => fairyColor(f.pool, f.rank));
  }

  get defines(): Record<string, number> {
    return { FAIRY_COUNT: this.count };
  }

  update(t: number): void {
    const { fairies } = this.choreo;
    for (let i = 0; i < fairies.length; i++) {
      this.choreo.fairyPosition(fairies[i], t, this.uniforms.uFairyPos.value[i]);
      const g = this.choreo.fairyGlow(fairies[i], t);
      this.uniforms.uFairyCol.value[i].copy(this.colors[i]).multiplyScalar(g);
    }
  }

  /** MeshStandardMaterial に妖精の光を加える */
  patch<M extends MeshStandardMaterial>(mat: M, specular = 0, shininess = 60): M {
    mat.defines = { ...(mat.defines ?? {}), ...this.defines };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFairyPos = this.uniforms.uFairyPos;
      shader.uniforms.uFairyCol = this.uniforms.uFairyCol;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vFWorld;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vFWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `varying vec3 vFWorld;\n${FAIRY_LIGHT_GLSL}\nvoid main() {`)
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 nW = inverseTransformDirection(normal, viewMatrix);
            vec3 vW = normalize(cameraPosition - vFWorld);
            // 金属は拡散反射が弱く、鏡面反射が自分の色を帯びる
            outgoingLight += 1.6 * (1.0 - 0.9 * metalnessFactor) * diffuseColor.rgb * fairyDiffuse(vFWorld, nW);
            outgoingLight += ${specular.toFixed(3)} * mix(vec3(1.0), diffuseColor.rgb, metalnessFactor) * fairySpecular(vFWorld, nW, vW, ${shininess.toFixed(1)});
          }
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => `fairy-${specular}-${shininess}`;
    return mat;
  }
}

/** 妖精の色: 旋律は金色、伴奏は青白い (1 人ずつ少しずつ違う) */
export function fairyColor(pool: number, rank: number): Vector3 {
  if (pool === 0) {
    const w = [0, 0.04, -0.03, 0.06, -0.05][rank % 5];
    return new Vector3(1.0, 0.8 + w, 0.5 + w);
  }
  const tints: [number, number, number][] = [
    [0.62, 0.82, 1.0],
    [0.75, 0.72, 1.0],
    [0.6, 0.95, 0.95],
    [0.85, 0.8, 1.0],
    [0.66, 0.86, 1.0],
  ];
  const [r, g, b] = tints[rank % tints.length];
  return new Vector3(r, g, b);
}
