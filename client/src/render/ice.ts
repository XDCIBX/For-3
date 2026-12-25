/**
 * Лёд вокруг замороженного: гранёная глыба с иглами у основания. Все глыбы — одна форма и один материал: шейдер сам рисует
 * светлые кромки, белые прожилки внутри (со сдвигом от взгляда — видна толщина), иней снизу и блики на гранях.
 */
import * as THREE from 'three';
import { crystalGeo, facet } from './fxkit';

let geo: THREE.BufferGeometry | null = null;
/** Глыба высотой 1 и радиусом 0,5, основание — в нуле. */
function iceGeo(): THREE.BufferGeometry {
  if (geo) return geo;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const put = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    const q = g.clone().applyMatrix4(m);
    pos.push(...q.attributes.position.array);
    nor.push(...q.attributes.normal.array);
    col.push(...q.attributes.color.array);
    q.dispose();
  };
  put(facet('iceBlock', [[0.44, -0.03], [0.53, 0.14], [0.47, 0.5], [0.5, 0.78], [0.33, 0.97], [0, 1.03]], 7, 0.24, 5, (y, r) => 0.62 + y * 0.28 + r * 0.24), new THREE.Matrix4());
  const o = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (i % 3) * 0.23;
    const h = [0.52, 0.3, 0.42, 0.24, 0.6, 0.28, 0.38, 0.33][i];
    o.position.set(Math.cos(a) * 0.45, -0.05, Math.sin(a) * 0.45);
    o.rotation.set(Math.sin(a) * (0.5 - h * 0.35), a * 2, -Math.cos(a) * (0.5 - h * 0.35), 'XZY');
    o.scale.set(0.75 + h * 0.6, h, 0.75 + h * 0.6);
    o.updateMatrix();
    put(crystalGeo(i), o.matrix);
  }
  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

let mat: THREE.ShaderMaterial | null = null;
function iceMat(): THREE.ShaderMaterial {
  return (mat ??= new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vN, vV, vP, vW;
      varying float vS, vY;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * w;
        vN = normalize(mat3(modelMatrix) * (normal / vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz))));
        vV = cameraPosition - w.xyz;
        // Узор — в мировых размерах, но привязан к глыбе
        vP = (w.xyz - modelMatrix[3].xyz);
        vW = w.xyz;
        vS = color.r;
        vY = position.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vV, vP, vW;
      varying float vS, vY;
      float h3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float vein(vec3 p, float w) { return 1.0 - smoothstep(0.0, w, abs(n3(p) - 0.5)); }
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float nv = abs(dot(n, v));
        float fres = pow(1.0 - nv, 2.4);
        // Внутренний слой: взгляд уходит вглубь, поэтому прожилки плывут относительно граней
        vec3 q = vP - v * 0.35;
        float crack = vein(q * vec3(2.1, 1.3, 2.1), 0.035) * 0.8 + vein(vP * vec3(3.1, 2.2, 3.1) + 7.0, 0.022) * 0.5;
        float cloud = smoothstep(0.45, 0.85, n3(q * 1.7 + 3.0) * 0.65 + n3(q * 4.3) * 0.35);
        vec3 l = normalize(vec3(0.45, 0.8, 0.4));
        float dif = 0.5 + 0.5 * dot(n, l);
        float spec = pow(max(dot(reflect(-l, n), v), 0.0), 36.0);
        float frost = 1.0 - smoothstep(-0.02, 0.24, vY + (n3(vP * 5.0) - 0.5) * 0.2);
        vec3 col = mix(vec3(0.02, 0.17, 0.34), vec3(0.16, 0.56, 0.78), clamp(dif * vS * 1.15, 0.0, 1.0));
        col = mix(col, vec3(0.72, 0.93, 1.0), clamp(fres * 0.75 + cloud * 0.3 + crack * 0.55 + frost * 0.6, 0.0, 1.0));
        col += spec * vec3(0.9, 1.0, 1.1);
        float a = clamp(0.36 + fres * 0.4 + cloud * 0.16 + crack * 0.3 + frost * 0.4 + spec, 0.0, 0.94);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  }));
}

/** Ледяная глыба по размеру тела: w — поперечник, h — высота. */
export function iceBlock(w: number, h: number): THREE.Mesh {
  const m = new THREE.Mesh(iceGeo(), iceMat());
  m.scale.set(w * 1.12, h, w * 1.12);
  m.renderOrder = 3;
  m.visible = false;
  return m;
}
