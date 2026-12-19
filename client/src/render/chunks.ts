import * as THREE from 'three';

/**
 * Разбивка больших мешей по участкам карты — для отсечения по пирамиде видимости.
 *
 * На большой карте (открытый мир) трава, цветы, деревья и земля, собранные в один меш на весь мир,
 * рисуются целиком, даже когда в кадре малая часть карты. Здесь такие меши режутся на квадраты
 * со стороной `cell`: в кадр и в карту теней попадают только ближние участки.
 */

const tmp = new THREE.Vector3();
const mtx = new THREE.Matrix4();

/** Делит InstancedMesh (и его контур) на участки; исходный меш убирается из родителя. */
export function splitInstanced(mesh: THREE.InstancedMesh, cell: number, pad = 0.6): THREE.InstancedMesh[] {
  const parent = mesh.parent;
  if (!parent || mesh.count < 2) return [mesh];
  const cells = new Map<string, number[]>();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, mtx);
    tmp.setFromMatrixPosition(mtx);
    const key = `${Math.floor(tmp.x / cell)},${Math.floor(tmp.z / cell)}`;
    let l = cells.get(key);
    if (!l) cells.set(key, (l = []));
    l.push(i);
  }
  if (cells.size < 2) return [mesh];
  const out: THREE.InstancedMesh[] = [];
  const col = new THREE.Color();
  for (const ids of cells.values()) {
    const m = new THREE.InstancedMesh(mesh.geometry, mesh.material, ids.length);
    ids.forEach((src, i) => {
      mesh.getMatrixAt(src, mtx);
      m.setMatrixAt(i, mtx);
      if (mesh.instanceColor) {
        mesh.getColorAt(src, col);
        m.setColorAt(i, col);
      }
    });
    m.castShadow = mesh.castShadow;
    m.receiveShadow = mesh.receiveShadow;
    m.renderOrder = mesh.renderOrder;
    m.userData = { ...mesh.userData };
    m.computeBoundingSphere();
    // Запас на покачивание травы и толщину контура
    if (m.boundingSphere) m.boundingSphere.radius += pad;
    m.frustumCulled = true;
    parent.add(m);
    out.push(m);
  }
  mesh.removeFromParent();
  mesh.dispose();
  return out;
}

/**
 * Делит обычный индексированный меш (землю) по центрам треугольников. Участки делят одни и те же
 * атрибуты вершин — копируется только индекс; сфера границ считается по своим треугольникам.
 */
export function splitMesh(mesh: THREE.Mesh, cell: number): THREE.Mesh[] {
  const parent = mesh.parent;
  const geo = mesh.geometry;
  const index = geo.index;
  if (!parent || !index) return [mesh];
  const pos = geo.attributes.position;
  const cells = new Map<string, number[]>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const i0 = index.getX(t);
    const i1 = index.getX(t + 1);
    const i2 = index.getX(t + 2);
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    const key = `${Math.floor((a.x + b.x + c.x) / 3 / cell)},${Math.floor((a.z + b.z + c.z) / 3 / cell)}`;
    let l = cells.get(key);
    if (!l) cells.set(key, (l = []));
    l.push(i0, i1, i2);
  }
  if (cells.size < 2) return [mesh];
  const out: THREE.Mesh[] = [];
  const box = new THREE.Box3();
  for (const idx of cells.values()) {
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr);
    g.setIndex(idx);
    box.makeEmpty();
    for (const i of idx) box.expandByPoint(a.fromBufferAttribute(pos, i));
    g.boundingBox = box.clone();
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mesh.material);
    m.position.copy(mesh.position);
    m.quaternion.copy(mesh.quaternion);
    m.scale.copy(mesh.scale);
    m.castShadow = mesh.castShadow;
    m.receiveShadow = mesh.receiveShadow;
    m.userData = { ...mesh.userData };
    parent.add(m);
    out.push(m);
  }
  mesh.removeFromParent();
  return out;
}
