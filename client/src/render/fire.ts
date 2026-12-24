import * as THREE from 'three';

/**
 * Живое пламя: щит лицом к камере, языки рисует шейдер (шум течёт вверх и рвёт край). Смешивание с предумноженной
 * прозрачностью: оранжевый край красит, сердцевина светит — видно и на светлом песке, и на тёмном камне (с простым
 * сложением цветов пламя на песке пропадало). Материал один на все костры, фаза — от места.
 */
const time = { value: 0 };
let mat: THREE.ShaderMaterial | null = null;
let geo: THREE.BufferGeometry | null = null;

function fireMaterial(): THREE.ShaderMaterial {
  return (mat ??= new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      varying float vPh;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec3 c = m[3].xyz;
        float s = length(m[1].xyz);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.45));
        vP = position.xy;
        vPh = fract(c.x * 0.37 + c.z * 0.73) * 31.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(c + (right * position.x * 0.46 + up * (position.y * 1.2 - 0.06)) * s, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vP;
      varying float vPh;
      float h(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float y = vP.y, t = uTime + vPh;
        float a = n(vec2(vP.x * 1.7 + vPh, y * 2.2 - t * 2.1));
        float b = n(vec2(vP.x * 3.9 - vPh, y * 4.6 - t * 3.7));
        // Качание растёт к верхушке
        float x = vP.x + (a - 0.5) * 1.15 * y + (b - 0.5) * 0.35 * y;
        // Капля: широкая внизу, сходится кверху; язычки разной высоты
        float top = 0.72 + 0.28 * n(vec2(x * 2.6 + vPh, t * 1.6));
        float k = clamp(y / top, 0.0, 1.0);
        float w = 0.74 * pow(1.0 - k, 0.72) * smoothstep(-0.25, 0.22, y);
        float d = (w - abs(x)) / 0.74 - b * 0.34 * k;
        float al = smoothstep(0.0, 0.1, d);
        if (al < 0.01) discard;
        float hot = clamp(d * 1.25 - y * 0.5 + 0.12, 0.0, 1.0);
        vec3 c = mix(vec3(0.86, 0.1, 0.01), vec3(1.0, 0.36, 0.02), smoothstep(0.0, 0.3, hot));
        c = mix(c, vec3(1.25, 0.8, 0.14), smoothstep(0.24, 0.56, hot));
        c = mix(c, vec3(1.6, 1.4, 0.75), smoothstep(0.56, 0.9, hot));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * al, al * 0.94);
      }`,
  }));
}

function fireGeo(): THREE.BufferGeometry {
  if (geo) return geo;
  geo = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
  // Щит разворачивает шейдер — границы для отсечения берём с запасом
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.3);
  return geo;
}

const tick = () => (time.value = (performance.now() / 1000) % 600);

/** Один костёр или факел. */
export class Flame {
  readonly group = new THREE.Group();
  constructor(scale = 1) {
    const m = new THREE.Mesh(fireGeo(), fireMaterial());
    m.userData.noBake = m.userData.noAO = true;
    this.group.add(m);
    this.group.scale.setScalar(scale);
  }
  update(_dt: number) {
    tick();
  }
}

/** Много огней одной отрисовкой (жаровни арены). */
export class FireField {
  readonly mesh: THREE.InstancedMesh;
  constructor(private spots: { x: number; y: number; z: number; s: number }[]) {
    this.mesh = new THREE.InstancedMesh(fireGeo(), fireMaterial(), spots.length);
    this.mesh.userData.noBake = this.mesh.userData.noAO = true;
    this.mesh.frustumCulled = false;
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => this.mesh.setMatrixAt(i, m.makeScale(s.s, s.s, s.s).setPosition(s.x, s.y, s.z)));
  }
  update() {
    tick();
  }
  pick(): { x: number; y: number; z: number; s: number } | undefined {
    return this.spots[(Math.random() * this.spots.length) | 0];
  }
}
