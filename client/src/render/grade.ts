import * as THREE from 'three';

/**
 * Цветокоррекция всей игры — внутри тональной кривой (CustomToneMapping), поэтому бесплатна на любом качестве:
 * её выполняет каждый материал, а в «ультра» — финальный проход постобработки (OutputPass).
 *
 * Поверх кинематографичной кривой ACES: насыщенность, мягкая S-кривая контраста, раздельное тонирование
 * (тени чуть холоднее, света теплее) и лёгкий «подъём» глубоких теней, чтобы они не проваливались в черноту.
 */
let installed = false;

export function installGrade() {
  if (installed) return;
  installed = true;
  // Источники света умений (3–5) всегда в сцене, но почти всегда погашены, а вдали от огня до точки не достают
  // и горящие. Свет нулевой яркости ничего не добавляет — видеокарта его пропускает, картинка та же.
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    /(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getPointShadow[^\n]*\n\s*#endif\n\s*)(RE_Direct\([^\n]*\);)/,
    '$1if ( directLight.visible ) { $2 }',
  );
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  const stub = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!chunk.includes(stub)) return;
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(
    stub,
    /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  vec3 c = ACESFilmicToneMapping( color );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  // Насыщенность: сильнее в средних тонах, в глубоких тенях и ярких светах — меньше
  float satK = 1.0 + 0.16 * smoothstep( 0.02, 0.25, l ) * ( 1.0 - smoothstep( 0.7, 1.0, l ) );
  c = max( vec3( 0.0 ), mix( vec3( l ), c, satK ) );
  // Раздельное тонирование: прохладные тени, тёплые света
  float hl = smoothstep( 0.08, 0.75, l );
  c *= mix( vec3( 0.95, 0.985, 1.05 ), vec3( 1.035, 1.0, 0.95 ), hl );
  // Мягкая S-кривая вокруг середины (в линейном пространстве середина ~0.18)
  vec3 lc = log2( max( c, vec3( 1e-4 ) ) / 0.18 );
  c = 0.18 * exp2( lc * 1.06 );
  // Подъём самых глубоких теней
  c = c + vec3( 0.006, 0.006, 0.009 ) * ( 1.0 - smoothstep( 0.0, 0.05, l ) );
  return saturate( c );
}`,
  );
}
