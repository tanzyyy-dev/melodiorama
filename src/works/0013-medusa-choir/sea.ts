import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group,
  Mesh, MeshBasicMaterial, PlaneGeometry, Points, Scene, ShaderMaterial, SphereGeometry,
} from 'three';
import { mulberry32 } from '../../core/math';
import { PEARL_RADIUS, THROAT, type voiceMotion } from './motion';

const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

// 画面奥の細い光柱と浅瀬。光の筋はすべて水面の同じ切れ目へ集まる。
export function ocean(scene: Scene) {
  const sea = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    depthWrite: false,
    vertexShader: `
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = vec4(position.xy,0.9999,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      void main() {
        vec2 q = st-vec2(.42,1.17);
        float ray = q.x / (1.31-st.y);
        float silk = .5+.25*sin(ray*36.+.65*sin(17.*ray))+.13*sin(79.*ray)+.12*sin(11.*ray);
        float veil = (0.25+silk*silk)*exp(-3.1*length(q*vec2(1.24,1.08)));
        vec3 water = mix(vec3(.006,.004,.031),vec3(.004,.054,.128),st.y);
        water += vec3(.047,.49,.64)*veil;
        water += vec3(.05,.007,.053)*exp(-6.*distance(st,vec2(.78,.28)));
        gl_FragColor=vec4(water,1.);
        ${output}
      }`,
  }));
  sea.frustumCulled = false;
  sea.renderOrder = -10;
  scene.add(sea);
  const rng = mulberry32(328);
  const xyz: number[] = [];
  for (let j = 0; j < 1800; j++) xyz.push(36*rng()-18, 28*rng()-14, -3-rng()*12);
  const particles = new BufferGeometry();
  particles.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  const snow = new Points(particles, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=1.6+4.8*pow(abs(sin(position.x*57.)),12.);
      }`,
    fragmentShader: `
      void main(){
        float g=1.-smoothstep(.0,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.33,.74,.9,.46*g*g);
        ${output}
      }`,
  }));
  scene.add(snow);
}

// 傘の放射管を角度と子午線の座標で描く。裏面を透かして向こう側の縁も見せる。
const bellVertex = `
  uniform float closeAmount;
  varying vec2 st;
  varying vec3 vEye;
  void main() {
    st=uv;
    float a=uv.x*6.283185;
    float b=uv.y*1.82;
    float pleat=cos(12.*a);
    float r=sin(b)*(1.-.25*closeAmount)*(.965+.035*pleat+.014*cos(24.*a));
    float h=cos(b)*(.83+.16*closeAmount) + .06*pleat*pow(uv.y,7.);
    vec3 p=vec3(r*cos(a),h,r*sin(a));
    vEye=(modelViewMatrix*vec4(p,1.)).xyz;
    gl_Position=projectionMatrix*vec4(vEye,1.);
  }`;
const bellFragment = `
  varying vec2 st;
  varying vec3 vEye;
  uniform vec3 tint;
  uniform float glow, alpha;
  void main(){
    vec3 normal=normalize(cross(dFdx(vEye),dFdy(vEye)));
    float rim=pow(max(0.,1.-abs(dot(normal,normalize(vEye)))),2.);
    float sheen=pow(max(0.,dot(normal,normalize(vec3(-.38,.66,.66)))),18.);
    float a=st.x*6.283185;
    float y=clamp(st.y,0.,1.);
    float channel=pow(.5+.5*cos(12.*a),28.);
    float lace=pow(.5+.5*cos(72.*a),6.)*smoothstep(.82,.99,y);
    float garland=exp(-110.*abs(y-.8-.083*cos(12.*a)));
    float seam=smoothstep(.957,.994,y);
    float specks=pow(.5+.5*cos(a*60.+3.*sin(y*10.)),10.)*pow(.5+.5*cos(y*89.),9.);
    float ribs=channel*.5+garland*.68+seam+.52*lace;
    vec3 ice=mix(tint,vec3(1.,.85,.61),.43);
    vec3 color=tint*(.13+.45*y+glow*1.15)+ice*ribs*(.36+glow*.92);
    color+=vec3(.68,.89,1.)*(rim*.7+sheen*.45+specks*.34);
    gl_FragColor=vec4(clamp(color,0.,3.),alpha*min(.97,.31+.38*rim+.38*ribs+.19*glow+.38*sheen));
    ${output}
  }`;

// 口腕の帯と触手を一つのメッシュに束ねる。折り返す帯の細い縁だけが光を返す。
function ribbons() {
  const position: number[] = [], indices: number[] = [];
  const rows = 52;
  for (let i = 0; i < 28; i++) {
    for (let j = 0; j <= rows; j++) {
      const b = position.length / 3;
      for (const side of [-1, 1]) position.push(side, j / rows, i);
      if (j < rows) indices.push(b,b+1,b+2, b+2,b+1,b+3);
    }
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(position, 3));
  mesh.setIndex(indices);
  return mesh;
}

const armVertex = `
  varying float fade, edge;
  uniform float closeAmount, wave;
  void main(){
    float i=position.z;
    float u=position.y;
    float a=i*2.39996;
    float silk=step(i,5.5);
    float r=mix(.89,.27,silk)*(1.-.25*closeAmount)*(1.-.54*u);
    float curl=a+u*(1.1+silk*4.3)+sin(wave)*u;
    float fold=sin(23.*u+2.*a+wave);
    float width=mix(.019,.095*(.7+.3*fold),silk)*(1.-.8*u);
    float len=1.2+.62*abs(sin(i*4.3))+.46*silk;
    vec3 p=vec3(r*cos(curl),-.14-len*u,r*sin(curl));
    p.x+=u*(.27*sin(6.*u+wave)+.21*sin(3.*u+a));
    p.z+=.14*u*cos(9.*u+a+wave);
    p+=width*position.x*vec3(mix(1.,cos(fold*2.),silk),.26,sin(fold*2.)*silk);
    edge=position.x;
    fade=(1.-smoothstep(.36,1.,u))*(.56+.24*fold);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const armFragment = `
  varying float fade,edge;
  uniform vec3 tint;
  uniform float glow, alpha;
  void main(){
    vec3 c=tint*(.58+1.3*glow)+vec3(.34,.27,.17)*pow(min(1.,abs(edge)),4.);
    gl_FragColor=vec4(c,clamp(fade,0.,1.)*alpha*.85);
    ${output}
  }`;

export function shoal(scene: Scene) {
  const dome = new PlaneGeometry(1, 1, 144, 32);
  const arms = ribbons();
  const orb = new SphereGeometry(1, 24, 16);
  const colors = [0xff5539, 0x0dcfb9, 0x955bf4, 0x26a5ff, 0xffbc58, 0xfc8db9, 0xffeaac];
  return colors.map((color, i) => {
    const group = new Group();
    const uniforms = {
      tint: { value: new Color(color) }, glow: { value: 0 }, alpha: { value: 1 },
      closeAmount: { value: 0 }, wave: { value: 0 },
    };
    function gauze(geometry: BufferGeometry, vertexShader: string, fragmentShader: string, order: number) {
      const material = new ShaderMaterial({
        uniforms, vertexShader, fragmentShader, transparent: true, side: DoubleSide, depthWrite: false,
      });
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      group.add(mesh);
    }
    gauze(arms, armVertex, armFragment, 1);
    gauze(dome, bellVertex, bellFragment, 3);
    const pearl = new Mesh(orb, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    pearl.scale.setScalar(PEARL_RADIUS);
    const core = new Mesh(orb, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    core.scale.set(0.31, 0.23, 0.31);
    core.position.y = THROAT + core.scale.y;
    pearl.renderOrder = core.renderOrder = 2;
    group.add(pearl, core);
    scene.add(group);
    return {
      group,
      update(state: ReturnType<ReturnType<typeof voiceMotion>>, intensity: number) {
        const { squeeze, glow, wake } = state;
        uniforms.closeAmount.value = squeeze;
        uniforms.glow.value = glow * intensity;
        uniforms.alpha.value = i < 4 ? 1 : 0.22 + 0.78 * wake;
        uniforms.wave.value = state.pitch * 0.21 + squeeze * 0.52 + glow * 0.7;
        pearl.position.y = state.pearl;
        pearl.material.color.setRGB(1.1, 0.72, 0.36).multiplyScalar(0.76 + glow);
        core.material.color.copy(uniforms.tint.value).multiplyScalar(0.28 + 1.55 * glow);
        core.material.opacity = pearl.material.opacity = uniforms.alpha.value;
      },
    };
  });
}
