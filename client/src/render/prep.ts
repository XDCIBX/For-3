import * as THREE from 'three';

/**
 * Подготовка сцены следующей фазы заранее, маленькими порциями между кадрами: сборка, шейдеры, видеопамять.
 * Без неё всё это делалось в миг перехода (таверна, поселение, арена, логово, открытый мир) и игра замирала.
 */
export class StagePrep {
  private job: { key: string; gen: Generator<void> } | null = null;
  /** Что уже готово (ключ: сцена, зерно, качество). */
  readonly done = new Set<string>();

  /** Что сейчас готовится. */
  get key(): string | null {
    return this.job?.key ?? null;
  }

  start(key: string, gen: Generator<void>) {
    this.job = { key, gen };
  }

  /** Бросить начатое (сцена понадобилась прямо сейчас или сменилось качество). */
  cancel() {
    this.job?.gen.return(undefined);
    this.job = null;
  }

  reset() {
    this.cancel();
    this.done.clear();
  }

  /** Сцену освободили: понадобится снова — готовить заново (и её, и умения для неё). */
  forget(stage: string) {
    for (const k of [...this.done]) if (k.endsWith(stage)) this.done.delete(k);
  }

  /** Поработать не дольше budget мс (хотя бы один шаг). */
  run(budget: number) {
    if (!this.job) return;
    const t0 = performance.now();
    do {
      if (this.job.gen.next().done) {
        this.done.add(this.job.key);
        this.job = null;
      }
    } while (this.job && performance.now() - t0 < budget);
  }
}

export interface WarmOpts {
  renderer: THREE.WebGLRenderer;
  /** Куда рисует игра: null — на экран, в «ультра» — буфер постобработки. От этого зависят варианты шейдеров. */
  target: () => THREE.WebGLRenderTarget | null;
  /** Одолжить сцене источники света умений (их число тоже входит в шейдер) и вернуть обратно. */
  lend: (scene: THREE.Scene) => () => void;
  /** Точка, вокруг которой начнётся игра в сцене, и радиус: дальнее загрузится по мере подхода. */
  at?: THREE.Vector3;
  radius?: number;
  /** Прогреть только это (само добавляется в сцену через lend): остальная сцена уже готова. */
  only?: THREE.Object3D;
}

const isDrawn = (o: THREE.Object3D) => (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (o as THREE.Line).isLine;

/** Число вершин объекта со всеми вложенными — мера объёма загрузки. */
function weight(o: THREE.Object3D): number {
  let n = 0;
  o.traverseVisible((c) => {
    const m = c as THREE.InstancedMesh;
    if (isDrawn(c) && m.geometry) n += (m.geometry.attributes.position?.count ?? 0) + (m.isInstancedMesh ? m.count * 4 : 0);
  });
  return n;
}

/**
 * Прогрев готовой сцены: сначала по одному представителю каждого вида материала — на компиляцию (она идёт в фоне),
 * затем, когда программы готовы, отрисовка сцены порциями в один пиксель: драйвер загружает геометрию и текстуры.
 * Кадр игры рисуется поверх сразу следом, на экране этого не видно.
 */
export function* warmScene(scene: THREE.Scene, o: WarmOpts): Generator<void> {
  const { renderer } = o;
  const reps = new Map<string, THREE.Object3D>();
  const pick = (c: THREE.Object3D) => {
    if (!isDrawn(c)) return;
    const m = c as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; instanceColor?: unknown };
    const mat = m.material as THREE.Material;
    if (!mat || Array.isArray(mat)) return;
    const key = `${mat.uuid}|${!!m.isInstancedMesh}|${!!m.instanceColor}|${!!m.isSkinnedMesh}|${m.geometry?.attributes.color?.itemSize === 4}`;
    if (!reps.has(key)) reps.set(key, c);
  };
  const cam = new THREE.PerspectiveCamera(110, 1, 0.5, 400);
  const at = o.at ?? new THREE.Vector3();
  const r = o.radius ?? 60;
  cam.position.set(at.x, r * 0.7, at.z + 0.01);
  cam.lookAt(at.x, 0, at.z);
  cam.updateMatrixWorld(true);

  const inScene = (fn: () => void) => {
    const back = o.lend(scene);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(o.target());
    try {
      fn();
    } finally {
      renderer.setRenderTarget(prev);
      back();
    }
  };
  inScene(() => (o.only ?? scene).traverse(pick));
  yield;
  const list = [...reps.values()];
  for (let i = 0; i < list.length; i += 3) {
    inScene(() => {
      for (const c of list.slice(i, i + 3)) {
        // Только сам объект, без вложенных: у них свои представители
        const kids = c.children;
        c.children = [];
        renderer.compile(c, cam, scene);
        c.children = kids;
      }
    });
    yield;
  }
  // Ждём видеодрайвер (не дольше пяти секунд): запрос неготовой программы остановил бы кадр
  const programs = () => (renderer.info.programs ?? []) as unknown as { isReady?: () => boolean }[];
  const t0 = performance.now();
  while (performance.now() - t0 < 5000 && programs().some((p) => p.isReady && !p.isReady())) yield;

  const root = o.only ?? scene;
  const parts = root.children.filter((c) => !(c as THREE.Light).isLight && c.visible && !c.userData.asleep);
  let from = 0;
  let sky = !!o.only;
  while (from < parts.length) {
    let to = from;
    let sum = 0;
    while (to < parts.length && (to === from || sum < 20000) && to - from < 160) sum += weight(parts[to++]);
    const now = new Set(parts.slice(from, to));
    from = to;
    inScene(() => {
      const hidden = root.children.filter((c) => c.visible && !(c as THREE.Light).isLight && !now.has(c));
      if (o.only) hidden.push(...scene.children.filter((c) => c.visible && !(c as THREE.Light).isLight && c !== o.only));
      for (const c of hidden) c.visible = false;
      // Небо рисуется своим шейдером — его достаточно один раз
      const bg = scene.background;
      if (sky) scene.background = null;
      sky = true;
      const sh = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      const vp = renderer.getViewport(new THREE.Vector4());
      const sc = renderer.getScissor(new THREE.Vector4());
      const st = renderer.getScissorTest();
      const rt = renderer.getRenderTarget();
      try {
        if (rt) {
          rt.viewport.set(0, 0, 1, 1);
          rt.scissor.set(0, 0, 1, 1);
          rt.scissorTest = true;
          renderer.setRenderTarget(rt);
        } else {
          renderer.setViewport(0, 0, 1, 1);
          renderer.setScissor(0, 0, 1, 1);
          renderer.setScissorTest(true);
        }
        renderer.render(scene, cam);
      } finally {
        if (rt) {
          rt.viewport.set(0, 0, rt.width, rt.height);
          rt.scissor.set(0, 0, rt.width, rt.height);
          rt.scissorTest = false;
        } else {
          renderer.setViewport(vp);
          renderer.setScissor(sc);
          renderer.setScissorTest(st);
        }
        renderer.shadowMap.needsUpdate = sh;
        scene.background = bg;
        for (const c of hidden) c.visible = true;
      }
    });
    yield;
  }
}
