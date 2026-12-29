import { decodeSnapshot, type DuelInfo, type Equip, type GameEvent, type Item, type Phase, type PlayerSnap, type Snapshot, type Stats, type Difficulty } from '@game/shared';

export type PlayerInfo = Omit<PlayerSnap, 'eq' | 'stats'> & { eq: Equip | null; stats: Stats | null };

/** Состояние игры на клиенте: последний снимок + накопленные данные. */
export class ClientState {
  myId = '';
  code = '';
  token = '';
  seed = 0;
  phase: Phase = 'lobby';
  prevPhase: Phase = 'lobby';
  round = 0;
  timer = 0;
  mobsLeft = 0;
  mobsTotal = 0;
  duel: DuelInfo | null = null;
  shop: Item[] = [];
  /** Открытый мир: секунд до нового товара у торговцев. */
  restock = 0;
  players = new Map<string, PlayerInfo>();
  order: string[] = [];
  result: Snapshot['result'] | null = null;
  snap: Snapshot | null = null;
  snapTime = 0;
  /** Игра на паузе у хоста. */
  paused = false;
  /** Сложность комнаты. */
  difficulty: Difficulty = 'easy';
  /** Лобби сохранённой игры: волна и её герои. */
  saved: Snapshot['sv'] | null = null;

  get me(): PlayerInfo | undefined {
    return this.players.get(this.myId);
  }

  apply(s: Snapshot): GameEvent[] {
    // Сервер шлёт только изменившиеся поля — восстанавливаем полные записи по прошлому снимку
    decodeSnapshot(s, this.snap);
    this.prevPhase = this.phase;
    this.phase = s.ph;
    this.round = s.rd;
    this.timer = s.tmr;
    this.mobsLeft = s.ml;
    this.mobsTotal = s.mt;
    this.duel = s.duel;
    this.paused = !!s.pz;
    this.saved = s.sv ?? null;
    if (s.result) this.result = s.result;
    if (s.shop) this.shop = s.shop;
    if (s.df) this.difficulty = s.df;
    if (s.ph !== 'tavern' && s.ph !== 'world' && s.ph !== 'siege_shop') this.shop = [];
    if (s.sr !== undefined) this.restock = s.sr;
    const seen = new Set<string>();
    for (const p of s.P) {
      seen.add(p.id);
      const old = this.players.get(p.id);
      this.players.set(p.id, { ...p, eq: p.eq ?? old?.eq ?? null, stats: p.stats ?? old?.stats ?? null, town: p.town ?? old?.town, pk: p.pk ?? old?.pk, of: p.of ?? old?.of });
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) this.players.delete(id);
    this.order = s.P.map((p) => p.id);
    this.snap = s;
    this.snapTime = performance.now();
    return s.E;
  }

  reset() {
    this.players.clear();
    this.phase = 'lobby';
    this.result = null;
    this.shop = [];
    this.snap = null;
    this.saved = null;
    this.paused = false;
  }
}
