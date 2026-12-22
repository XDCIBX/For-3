import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addOutline, charMat, toon } from './toon';
import { charLayer } from './charAtlas';

/**
 * «Запекание» моделей: детали внутри каждой анимируемой группы (рука, нога,
 * голова…) склеиваются в один меш с цветами в вершинах. Вместо десятков
 * отрисовок на персонажа остаётся по 2–3 на группу, а анимация групп
 * сохраняется. Оригинальные детали прячутся и возвращаются при unbake().
 */

const geoCache = new Map<string, THREE.BufferGeometry>();
/**
 * Сколько мешей пользуется склеенной геометрией. Без пользователей она освобождается
 * (с задержкой до конца текущей задачи — при смене экипировки неизменные части
 * сразу же берутся снова и не пересобираются). Без этого каждая покупка в лавке
 * оставляла в видеопамяти новые склейки, и к 25-й волне их набирались тысячи.
 */
const refs = new Map<THREE.BufferGeometry, number>();
const keyOf = new Map<THREE.BufferGeometry, string>();
const pending = new Set<THREE.BufferGeometry>();
let flushQueued = false;

function acquire(g: THREE.BufferGeometry): THREE.BufferGeometry {
  refs.set(g, (refs.get(g) ?? 0) + 1);
  return g;
}

function release(g: THREE.BufferGeometry) {
  const n = (refs.get(g) ?? 0) - 1;
  refs.set(g, Math.max(0, n));
  if (n > 0) return;
  pending.add(g);
  if (!flushQueued) {
    flushQueued = true;
    setTimeout(flush, 0);
  }
}

function flush() {
  flushQueued = false;
  for (const g of pending) {
    if ((refs.get(g) ?? 0) > 0) continue;
    const k = keyOf.get(g);
    if (k !== undefined && geoCache.get(k) === g) geoCache.delete(k);
    refs.delete(g);
    keyOf.delete(g);
    g.dispose();
  }
  pending.clear();
}

/** Освободить склейки внутри объекта (модель героя снята, сцена больше не нужна). */
/** Помечает геометрию, принадлежащую одной модели: её освобождает releaseBaked (общие из кэша не помечать). */
export function own<T extends THREE.BufferGeometry>(g: T): T {
  g.userData.own = true;
  return g;
}

export function releaseBaked(root: THREE.Object3D) {
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    // Контур делит геометрию со своим мешем — считаем её один раз
    if (m.isMesh && m.userData.baked && m.name !== 'outline' && refs.has(m.geometry)) release(m.geometry);
    else if (m.isMesh && m.geometry?.userData.own) m.geometry.dispose();
    const sk = m.userData?.skeleton as THREE.Skeleton | undefined;
    if (sk) skeletons.add(sk);
  });
  // Текстура матриц костей скелета живёт в видеопамяти — освобождаем вместе со склейкой
  for (const sk of skeletons) sk.dispose();
}
const tmp = new THREE.Matrix4();
const tmpColor = new THREE.Color();

interface Part {
  mesh: THREE.Mesh;
  matrix: THREE.Matrix4;
  outline: number;
  /** Номер кости (для скелетной склейки персонажа). */
  bone?: number;
  /**
   * Гибкая деталь (плащ, борода, кончик шляпы): вершины плавно распределены по цепочке костей вдоль ломаной
   * их опор — деталь гнётся волной, а не поворачивается доской. Задаётся userData.chain = [кость, …] у меша.
   */
  chain?: { bones: number[]; p: [number, number, number][] };
}

function canBake(m: THREE.Mesh): boolean {
  const mat = m.material as THREE.MeshStandardMaterial;
  if (Array.isArray(mat) || !mat || !(mat as THREE.Material & { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) return false;
  if (mat.transparent || mat.emissive.getHex() !== 0) return false;
  // Цвета в вершинах склейка умеет перенести (умножает на цвет материала), если они есть в геометрии
  if (mat.vertexColors && !m.geometry.attributes.color) return false;
  if (m.userData.noBake || m.name === 'outline' || !m.visible) return false;
  // Свой шейдер (базальт с прожилками, земля логова, качание листвы) склейка не перенесёт
  if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
  return !!m.geometry.attributes.normal;
}

/** Нельзя прятать меш, если внутри него есть детали, которые не склеиваются (они бы исчезли вместе с ним). */
function safeToHide(m: THREE.Mesh): boolean {
  let ok = true;
  m.traverse((c) => {
    if (c === m || c.name === 'outline') return;
    if (!(c as THREE.Mesh).isMesh || !canBake(c as THREE.Mesh)) ok = false;
  });
  return ok;
}

function outlineOf(m: THREE.Mesh): number {
  const o = m.children.find((c) => c.name === 'outline') as THREE.Mesh | undefined;
  return o ? ((o.material as THREE.ShaderMaterial).uniforms.thickness.value as number) : 0;
}

/** Детали группы, включая неподвижные подгруппы; группы с userData.anim запекаются отдельно. */
function collect(group: THREE.Object3D, out: Part[], groups: THREE.Object3D[]) {
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const walk = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (c.userData.baked) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        if (canBake(m) && safeToHide(m)) out.push({ mesh: m, matrix: tmp.multiplyMatrices(inv, m.matrixWorld).clone(), outline: outlineOf(m) });
        walk(m);
      } else if (!(c as THREE.Sprite).isSprite && !(c as THREE.Points).isPoints) {
        // Анимируемые группы запекаются отдельно, неподвижные — вклеиваются в текущую
        if (c.userData.anim) groups.push(c);
        else walk(c);
      }
    }
  };
  walk(group);
}

/** Меняет обход всех граней на противоположный (лицо ↔ изнанка); нормали не трогает. */
function reverseFaces(g: THREE.BufferGeometry) {
  if (g.index) {
    const idx = g.index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    return;
  }
  for (const name of Object.keys(g.attributes)) {
    const at = g.attributes[name] as THREE.BufferAttribute;
    const sz = at.itemSize;
    const arr = at.array as Float32Array;
    for (let i = 0; i + 2 < at.count; i += 3)
      for (let c = 0; c < sz; c++) {
        const t = arr[(i + 1) * sz + c];
        arr[(i + 1) * sz + c] = arr[(i + 2) * sz + c];
        arr[(i + 2) * sz + c] = t;
      }
  }
}

function buildGeometry(parts: Part[], withUv: boolean, char = false): THREE.BufferGeometry {
  const key = parts
    .map((p) => {
      const mt = p.mesh.material as THREE.MeshStandardMaterial;
      return `${p.mesh.geometry.uuid}:${mt.color.getHexString()}:${mt.roughness}:${mt.metalness}:${mt.side}:${mt.map ? `${mt.map.source.uuid},${mt.map.repeat.x},${mt.map.repeat.y}` : ''}:${p.bone ?? ''}:${p.chain ? `${p.chain.bones.join(',')}/${p.chain.p.map((v) => v.map((c) => c.toFixed(3)).join(' ')).join(',')}` : ''}:${p.matrix.elements.map((e) => e.toFixed(3)).join(',')}`;
    })
    .join('|') + (withUv ? 'uv' : '') + (char ? 'char' : '') + (parts[0]?.bone !== undefined ? 'skin' : '');
  let g = geoCache.get(key);
  if (g) return acquire(g);
  const geos = parts.map((p) => {
    const src = p.mesh.geometry;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', src.attributes.position.clone());
    geo.setAttribute('normal', src.attributes.normal.clone());
    const pmap = (p.mesh.material as THREE.MeshStandardMaterial).map;
    if (withUv && src.attributes.uv && (pmap || !char)) {
      const uv = src.attributes.uv.clone();
      // Повтор и сдвиг текстуры детали — сразу в координаты (материал у склейки персонажа общий)
      const { repeat: rp, offset: of } = char && pmap ? pmap : { repeat: { x: 1, y: 1 }, offset: { x: 0, y: 0 } };
      if (rp.x !== 1 || rp.y !== 1 || of.x !== 0 || of.y !== 0) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rp.x + of.x, uv.getY(i) * rp.y + of.y);
      geo.setAttribute('uv', uv);
    } else if (withUv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    if (src.index) geo.setIndex(src.index.clone());
    geo.applyMatrix4(p.matrix);
    // Зеркальная деталь (отрицательный масштаб): three разворачивает её при отрисовке, в склейке — разворачиваем сами
    if (p.matrix.determinant() < 0) reverseFaces(geo);
    // Двусторонняя деталь (плащ, капюшон, перепонка): склейка рисует только лицевую сторону,
    // поэтому добавляем вывернутую копию — изнанка не пропадает
    if ((p.mesh.material as THREE.Material).side === THREE.DoubleSide) {
      const back = geo.clone();
      reverseFaces(back);
      const bn = back.attributes.normal;
      for (let i = 0; i < bn.count; i++) bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i));
      const both = mergeGeometries([geo, back]);
      if (both) {
        geo.copy(both);
      }
    }
    tmpColor.copy((p.mesh.material as THREE.MeshStandardMaterial).color);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    // Запечённое затенение: поверхности, смотрящие вниз (под подбородком, подмышки, низ одежды), темнее —
    // объём как от рассеянного света неба без дорогого SSAO
    const nrm = geo.attributes.normal;
    const vc = (p.mesh.material as THREE.MeshStandardMaterial).vertexColors ? (p.mesh.geometry.attributes.color as THREE.BufferAttribute | undefined) : undefined;
    for (let i = 0; i < n; i++) {
      const ny = nrm.getY(i);
      const ao = 0.74 + 0.26 * Math.min(1, Math.max(0, (ny + 0.85) / 1.5));
      if (vc) {
        const j = i % vc.count;
        col.set([tmpColor.r * ao * vc.getX(j), tmpColor.g * ao * vc.getY(j), tmpColor.b * ao * vc.getZ(j)], i * 3);
      } else col.set([tmpColor.r * ao, tmpColor.g * ao, tmpColor.b * ao], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Шероховатость и металличность детали — в вершины (см. pbrAttr в toon.ts)
    const mt = p.mesh.material as THREE.MeshStandardMaterial;
    const pbr = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) pbr.set([mt.roughness, mt.metalness], i * 2);
    geo.setAttribute('pbr', new THREE.BufferAttribute(pbr, 2));
    // Слой массива текстур персонажей (0 — деталь без текстуры)
    if (char) geo.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(n).fill(charLayer(pmap)), 1));
    if (p.chain) {
      // Гибкая привязка: вершина проецируется на ближайший отрезок ломаной опор — так получается её место
      // вдоль цепочки (u). Между соседними опорами вес плавно переходит к следующей кости. Для вертикальной
      // цепочки (плащ, борода) это просто высота; загнутые детали (свисающий кончик капюшона) гнутся верно.
      const cb = p.chain.bones;
      const P = p.chain.p.map((v) => new THREE.Vector3(...v));
      const acc = [0];
      for (let j = 1; j < P.length; j++) acc.push(acc[j - 1] + P[j].distanceTo(P[j - 1]));
      const cu = acc.map((a) => -a);
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      const pos = geo.attributes.position;
      const ss = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
      const v = new THREE.Vector3();
      const d = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i);
        let best = Infinity;
        let u = 0;
        for (let j = 1; j < P.length; j++) {
          d.subVectors(P[j], P[j - 1]);
          const len2 = Math.max(1e-8, d.lengthSq());
          const t = v.clone().sub(P[j - 1]).dot(d) / len2;
          // За первой и последней опорой цепочка продолжается прямо
          const tc = j === 1 && t < 0 ? t : j === P.length - 1 && t > 1 ? t : Math.min(1, Math.max(0, t));
          const dist = v.distanceToSquared(P[j - 1].clone().addScaledVector(d, Math.min(1, Math.max(0, t))));
          if (dist < best - 1e-9) {
            best = dist;
            u = -(acc[j - 1] + tc * Math.sqrt(len2));
          }
        }
        const y = u;
        // s[j] — насколько вершина уже «дальше» опоры j (j ≥ 1)
        const w: number[] = [];
        let prev = 1;
        for (let j = 1; j <= cb.length; j++) {
          const band = j < cb.length ? Math.max(0.03, (cu[j - 1] - cu[j]) * 0.55) : 0;
          const sj = j < cb.length ? ss((cu[j] + band - y) / (2 * band)) : 0;
          w.push(prev - sj);
          prev = sj;
        }
        // Две самые весомые кости
        const order = w.map((v, j) => [v, j]).sort((a, b) => b[0] - a[0]);
        const [a, b] = [order[0], order[1] ?? [0, 0]];
        const sum = a[0] + b[0] || 1;
        si[i * 4] = cb[a[1]];
        si[i * 4 + 1] = cb[b[1]];
        sw[i * 4] = a[0] / sum;
        sw[i * 4 + 1] = b[0] / sum;
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    } else if (p.bone !== undefined) {
      // Жёсткая привязка к одной кости: деталь движется вместе со своей группой (рука, голова…)
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        si[i * 4] = p.bone;
        sw[i * 4] = 1;
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    return geo;
  });
  // Индексированные и неиндексированные геометрии не смешиваются — приводим к одному виду
  const anyIndexed = geos.some((x) => x.index);
  const anyPlain = geos.some((x) => !x.index);
  const uniform = anyIndexed && anyPlain ? geos.map((x) => (x.index ? x.toNonIndexed() : x)) : geos;
  g = mergeGeometries(uniform) ?? new THREE.BufferGeometry();
  g.computeBoundingSphere();
  geoCache.set(key, g);
  keyOf.set(g, key);
  return acquire(g);
}

function bakeGroup(group: THREE.Object3D) {
  const parts: Part[] = [];
  const nested: THREE.Object3D[] = [];
  collect(group, parts, nested);
  if (parts.length >= 2) {
    // Корзины: (текстура) × (с контуром / без)
    const buckets = new Map<string, Part[]>();
    for (const p of parts) {
      const key = String(p.outline > 0);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(p);
    }
    for (const b of buckets.values()) {
      const merged = new THREE.Mesh(buildGeometry(b, true, true), charMat(true));
      merged.userData.baked = true;
      merged.raycast = () => {};
      const ol = b.reduce((s, p) => s + p.outline, 0) / b.length;
      if (ol > 0) {
        addOutline(merged, Math.round(ol * 1000) / 1000);
        merged.children[0].userData.baked = true;
      }
      group.add(merged);
      for (const p of b) {
        p.mesh.visible = false;
        p.mesh.userData.hiddenByBake = true;
      }
    }
  }
  for (const n of nested) bakeGroup(n);
}

/**
 * Склеить детали персонажа. Вызывать после того, как модель полностью собрана.
 *
 * Скелетная склейка: каждая анимируемая группа (userData.anim) становится костью одного скелета,
 * а все детали — одним мешем на текстуру (SkinnedMesh с жёсткой привязкой вершин к костям). Анимация
 * групп работает как прежде, а вместо 9–25 отрисовок на персонажа остаётся 1–4. Группы, которые
 * прячутся во время игры (крылья демона, облик зверя, летящий молот — userData.ownMesh или скрытые
 * при склейке), склеиваются по-старому, отдельным мешем внутри группы, чтобы их можно было скрыть.
 */
export function bake(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const bones: THREE.Object3D[] = [root];
  const parts: Part[] = [];
  const separate: THREE.Object3D[] = [];
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const walk = (o: THREE.Object3D, bone: number) => {
    for (const c of o.children) {
      if (c.userData.baked) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        if (canBake(m) && safeToHide(m)) parts.push({ mesh: m, matrix: tmp.multiplyMatrices(inv, m.matrixWorld).clone(), outline: 0, bone });
        walk(m, bone);
      } else if (!(c as THREE.Sprite).isSprite && !(c as THREE.Points).isPoints) {
        if (!c.visible || c.userData.ownMesh) {
          // Переключаемые группы — своим мешем
          if (c.userData.anim || c.userData.ownMesh) separate.push(c);
          continue;
        }
        if (c.userData.anim) {
          bones.push(c);
          walk(c, bones.length - 1);
        } else walk(c, bone);
      }
    }
  };
  walk(root, 0);
  // Гибкие детали: номера костей цепочки и места их опор (в координатах склейки)
  const pv = new THREE.Vector3();
  for (const p of parts) {
    const chain = p.mesh.userData.chain as THREE.Object3D[] | undefined;
    if (!chain) continue;
    const idx = chain.map((b) => bones.indexOf(b));
    if (idx.some((i) => i < 0)) continue;
    p.chain = { bones: idx, p: chain.map((b) => pv.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv).toArray()) };
  }
  if (parts.length >= 2) {
    const skeleton = new THREE.Skeleton(bones as THREE.Bone[]);
    // Все детали — одним мешем: фактуры лежат слоями общего массива текстур (charAtlas.ts)
    for (const b of [parts]) {
      const merged = new THREE.SkinnedMesh(buildGeometry(b, true, true), charMat(true));
      merged.userData.baked = true;
      merged.userData.skeleton = skeleton;
      merged.raycast = () => {};
      root.add(merged);
      merged.updateMatrixWorld(true);
      merged.bind(skeleton, merged.matrixWorld);
      // Рамка для отсечения камерой — по позе склейки с запасом на взмахи рук и ног
      merged.computeBoundingSphere();
      if (merged.boundingSphere) merged.boundingSphere.radius *= 1.3;
      for (const p of b) {
        p.mesh.visible = false;
        p.mesh.userData.hiddenByBake = true;
      }
    }
  }
  for (const g of separate) bakeGroup(g);
}

/** Вернуть исходные детали (перед изменением экипировки). */
export function unbake(root: THREE.Object3D) {
  const remove: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData.baked && !o.parent?.userData.baked) remove.push(o);
    if (o.userData.hiddenByBake) {
      o.visible = true;
      o.userData.hiddenByBake = false;
    }
  });
  for (const o of remove) {
    releaseBaked(o);
    o.removeFromParent();
  }
}

/**
 * Склейка неподвижных декораций сцены по участкам (chunk × chunk):
 * сотни мелких деталей превращаются в несколько мешей на участок,
 * а участки вне экрана по-прежнему отсекаются камерой.
 * atlas — фактуры деталей берутся из общего массива текстур (как у персонажей): участок — одна отрисовка
 * (две с контуром) при любом числе фактур. Подходит для зданий и сооружений с текстурами до 256².
 */
export function bakeStatic(root: THREE.Object3D, chunk = 12, atlas = false) {
  root.updateWorldMatrix(true, true);
  // Склейка добавляется в сам root — матрицы деталей считаем относительно него (root может быть сдвинут)
  const inv = root.matrixWorld.clone().invert();
  const groups = new Map<string, Part[]>();
  const pos = new THREE.Vector3();
  const victims: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.userData.baked) return;
    if (!canBake(m) || !safeToHide(m)) return;
    // Пропускаем скрытое и всё, что анимируется (помечено userData.dynamic)
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible || q.userData.dynamic) return;
    m.getWorldPosition(pos);
    const cx = Math.floor(pos.x / chunk);
    const cz = Math.floor(pos.z / chunk);
    const map = (m.material as THREE.MeshStandardMaterial).map;
    const ol = outlineOf(m);
    const key = `${cx},${cz}|${atlas ? 'atlas' : (map?.uuid ?? '-')}|${ol > 0}|${m.castShadow}|${m.receiveShadow}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push({ mesh: m, matrix: inv.clone().multiply(m.matrixWorld), outline: ol });
    victims.push(m);
  });
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    const map = (parts[0].mesh.material as THREE.MeshStandardMaterial).map ?? undefined;
    const merged = atlas
      ? new THREE.Mesh(buildGeometry(parts, true, true), charMat(false))
      : new THREE.Mesh(buildGeometry(parts, !!map), toon(0xffffff, { vertexColors: true, map, pbrAttr: true }));
    merged.userData.baked = true;
    merged.raycast = () => {};
    const ol = parts.reduce((s, p) => s + p.outline, 0) / parts.length;
    if (ol > 0) addOutline(merged, Math.round(ol * 1000) / 1000);
    merged.castShadow = parts[0].mesh.castShadow;
    merged.receiveShadow = parts[0].mesh.receiveShadow;
    root.add(merged);
    for (const p of parts) p.mesh.userData.staticBaked = true;
  }
  // Убираем склеенные оригиналы из сцены — меньше обхода графа каждый кадр
  for (const m of victims) {
    if (!m.userData.staticBaked) continue;
    const parent = m.parent;
    m.removeFromParent();
    // пустые группы-контейнеры тоже убираем
    let p = parent;
    while (p && p !== root && p.children.length === 0) {
      const up: THREE.Object3D | null = p.parent;
      p.removeFromParent();
      p = up;
    }
  }
}
